import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueuedTimeReport } from '@/contracts/time-report';

const USER_DATA_DIR = '/tmp/dtt-app-test-time-report';
const DB_PATH = join(USER_DATA_DIR, 'chronos.sqlite3');
const REPORT_INTERVAL_MS = 60_000;

const getTracking = vi.fn();
const readSession = vi.fn();
const pauseAllSync = vi.fn();
const uploadTimeReport = vi.fn();
const elapsedOfOpenPeriodMs = vi.fn();
const isSessionSynced = vi.fn();
const isBackedOff = vi.fn();
const noteThrottled = vi.fn();
const clearBackoff = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(USER_DATA_DIR) }
}));

vi.mock('@/main/services/tracking', () => ({
    getTracking: (...args: unknown[]) => getTracking(...args),
    elapsedOfOpenPeriodMs: (...args: unknown[]) => elapsedOfOpenPeriodMs(...args),
    isSessionSynced: (...args: unknown[]) => isSessionSynced(...args)
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args)
}));

vi.mock('@/main/services/sync/account', () => ({
    pauseAllSync: (...args: unknown[]) => pauseAllSync(...args)
}));

vi.mock('@/main/services/sync/backoff', () => ({
    isBackedOff: (...args: unknown[]) => isBackedOff(...args),
    noteThrottled: (...args: unknown[]) => noteThrottled(...args),
    clearBackoff: (...args: unknown[]) => clearBackoff(...args)
}));

vi.mock('@/main/services/time-report/api', () => ({
    uploadTimeReport: (...args: unknown[]) => uploadTimeReport(...args)
}));

async function loadService() {
    vi.resetModules();

    return import('@/main/services/time-report');
}

async function getDb(): Promise<DatabaseSync> {
    const db = await import('@/main/services/db');

    return db.getDb();
}

async function loadTimeReportQueue() {
    return import('@/main/services/sync/time-report-queue');
}

function insertPendingReport(db: DatabaseSync, entry: QueuedTimeReport): void {
    db.prepare(
        `INSERT INTO tracked_time_reports (
            id, client_session_id, organization_slug, task_id, user_id,
            captured_at, elapsed_ms, upload_attempts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
        entry.id,
        entry.clientSessionId,
        entry.organizationSlug,
        entry.taskId,
        entry.userId,
        entry.capturedAt,
        entry.elapsedMs,
        entry.uploadAttempts
    );
}

function trackingSession(overrides: Record<string, unknown> = {}) {
    return {
        clientSessionId: 'a1b2c3d4-1a2b-4c3d-9e0f-112233445566',
        userId: 'member-1',
        organizationSlug: 'atlas-labs',
        taskId: 501,
        taskTitle: 'Offline sync',
        projectName: 'Mobile App',
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        durationMs: 0,
        runningSince: 1_757_000_000_000,
        runningSinceMono: 1000,
        periods: [{ startedAt: '2026-09-04T13:00:00.000Z', endedAt: null }],
        syncState: 'pending',
        ...overrides
    };
}

function queuedEntry(overrides: Partial<QueuedTimeReport> = {}): QueuedTimeReport {
    return {
        id: 'report-1',
        clientSessionId: 'a1b2c3d4-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'atlas-labs',
        taskId: 501,
        userId: 'member-1',
        capturedAt: '2026-09-04T13:00:00.000Z',
        elapsedMs: 60_000,
        uploadAttempts: 0,
        ...overrides
    };
}

describe('time report service', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-04T13:00:00.000Z'));

        getTracking.mockReset();
        readSession.mockReset();
        pauseAllSync.mockReset();
        uploadTimeReport.mockReset();
        elapsedOfOpenPeriodMs.mockReset();
        isSessionSynced.mockReset();
        isSessionSynced.mockReturnValue(true);
        isBackedOff.mockReset();
        noteThrottled.mockReset();
        clearBackoff.mockReset();

        isBackedOff.mockReturnValue(false);
        getTracking.mockReturnValue(null);
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        uploadTimeReport.mockResolvedValue({ ok: true });
        elapsedOfOpenPeriodMs.mockReturnValue(0);

        mkdirSync(USER_DATA_DIR, { recursive: true });

        for (const suffix of ['', '-wal', '-shm']) {
            rmSync(`${DB_PATH}${suffix}`, { force: true });
        }
    });

    afterEach(() => {
        vi.useRealTimers();

        for (const suffix of ['', '-wal', '-shm']) {
            rmSync(`${DB_PATH}${suffix}`, { force: true });
        }
    });

    describe('report timer', () => {
        it('persists nothing until the first interval elapses', async () => {
            getTracking.mockReturnValue(trackingSession());
            elapsedOfOpenPeriodMs.mockReturnValue(REPORT_INTERVAL_MS);

            const timeReport = await loadService();

            timeReport.startTimeReportTimer();

            expect(timeReport.getQueue()).toHaveLength(0);
        });

        it('persists the full elapsed time as the delta on the first tick of a new period', async () => {
            getTracking.mockReturnValue(trackingSession());
            elapsedOfOpenPeriodMs.mockReturnValue(REPORT_INTERVAL_MS);

            const timeReport = await loadService();

            timeReport.startTimeReportTimer();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

            expect(timeReport.getQueue()).toEqual([
                expect.objectContaining({ elapsedMs: REPORT_INTERVAL_MS, uploadAttempts: 0 })
            ]);
        });

        it('persists only the increment since the previous tick', async () => {
            getTracking.mockReturnValue(trackingSession());
            elapsedOfOpenPeriodMs.mockReturnValue(REPORT_INTERVAL_MS);

            const timeReport = await loadService();

            timeReport.startTimeReportTimer();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

            elapsedOfOpenPeriodMs.mockReturnValue(REPORT_INTERVAL_MS * 2);
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

            expect(timeReport.getQueue()).toEqual([
                expect.objectContaining({ elapsedMs: REPORT_INTERVAL_MS }),
                expect.objectContaining({ elapsedMs: REPORT_INTERVAL_MS })
            ]);
        });

        it('resets the cursor and reports from zero when a new open period begins (resume/switch)', async () => {
            getTracking.mockReturnValue(trackingSession({ runningSinceMono: 1000 }));
            elapsedOfOpenPeriodMs.mockReturnValue(REPORT_INTERVAL_MS);

            const timeReport = await loadService();

            timeReport.startTimeReportTimer();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

            getTracking.mockReturnValue(trackingSession({ runningSinceMono: 999_000 }));
            elapsedOfOpenPeriodMs.mockReturnValue(5_000);
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

            expect(timeReport.getQueue()).toEqual([
                expect.objectContaining({ elapsedMs: REPORT_INTERVAL_MS }),
                expect.objectContaining({ elapsedMs: 5_000 })
            ]);
        });

        it('persists nothing when no session is running', async () => {
            const timeReport = await loadService();

            timeReport.startTimeReportTimer();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

            expect(timeReport.getQueue()).toHaveLength(0);
        });

        it('persists nothing while paused', async () => {
            getTracking.mockReturnValue(trackingSession({ status: 'paused' }));

            const timeReport = await loadService();

            timeReport.startTimeReportTimer();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

            expect(timeReport.getQueue()).toHaveLength(0);
        });

        it('persists nothing when the computed delta is zero', async () => {
            getTracking.mockReturnValue(trackingSession());
            elapsedOfOpenPeriodMs.mockReturnValue(0);

            const timeReport = await loadService();

            timeReport.startTimeReportTimer();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

            expect(timeReport.getQueue()).toHaveLength(0);
        });

        it('flushes the remaining delta when the timer stops', async () => {
            getTracking.mockReturnValue(trackingSession());
            elapsedOfOpenPeriodMs.mockReturnValue(45_000);

            const timeReport = await loadService();

            timeReport.startTimeReportTimer();
            timeReport.stopTimeReportTimer();

            expect(timeReport.getQueue()).toEqual([expect.objectContaining({ elapsedMs: 45_000 })]);
        });

        it('stops the recurring tick once the timer is stopped', async () => {
            getTracking.mockReturnValue(trackingSession());
            elapsedOfOpenPeriodMs.mockReturnValue(REPORT_INTERVAL_MS);

            const timeReport = await loadService();

            timeReport.startTimeReportTimer();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);
            timeReport.stopTimeReportTimer();

            elapsedOfOpenPeriodMs.mockClear();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS * 3);

            expect(elapsedOfOpenPeriodMs).not.toHaveBeenCalled();
        });
    });

    describe('reportNowFor (task switch while running)', () => {
        it('attributes the flush to the given session rather than the current one', async () => {
            const closed = trackingSession({
                clientSessionId: 'closed-session',
                taskId: 501,
                runningSinceMono: 1000
            });

            getTracking.mockReturnValue(
                trackingSession({ clientSessionId: 'opened-session', runningSinceMono: 500_000 })
            );
            elapsedOfOpenPeriodMs.mockReturnValue(20_000);

            const timeReport = await loadService();

            timeReport.reportNowFor(closed);

            expect(timeReport.getQueue()).toEqual([
                expect.objectContaining({ clientSessionId: 'closed-session', elapsedMs: 20_000 })
            ]);
        });

        it('does nothing when there is no accumulated time to flush', async () => {
            elapsedOfOpenPeriodMs.mockReturnValue(0);

            const timeReport = await loadService();

            timeReport.reportNowFor(trackingSession());

            expect(timeReport.getQueue()).toHaveLength(0);
        });
    });

    describe('durable queue recovery', () => {
        it('recovers a queue previously persisted to the db', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());

            expect(timeReport.getQueue()).toEqual([queuedEntry()]);
        });

        it('survives a fresh module load — durable, not in-memory', async () => {
            await loadService();
            insertPendingReport(await getDb(), queuedEntry());

            const second = await loadService();

            expect(second.getQueue()).toEqual([queuedEntry()]);
        });
    });

    describe('upload with retry', () => {
        it('uploads a queued item and removes it on success', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadTimeReport.mockResolvedValue({ ok: true });

            await timeReport.retryQueuedUploads();

            expect(uploadTimeReport).toHaveBeenCalledWith(
                'token-123',
                expect.objectContaining({ id: 'report-1' })
            );
            expect(timeReport.getQueue()).toHaveLength(0);
        });

        it('keeps a failed upload queued and increments its attempt count', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadTimeReport.mockResolvedValue({ ok: false, errorKind: 'retryable' });

            await timeReport.retryQueuedUploads();

            expect(timeReport.getQueue()).toEqual([
                expect.objectContaining({ id: 'report-1', uploadAttempts: 1 })
            ]);

            await timeReport.retryQueuedUploads();

            expect(uploadTimeReport).toHaveBeenCalledTimes(2);
            expect(timeReport.getQueue()).toEqual([
                expect.objectContaining({ id: 'report-1', uploadAttempts: 2 })
            ]);
        });

        it('never resends a report the backend accepted', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadTimeReport.mockResolvedValue({ ok: true });

            await timeReport.retryQueuedUploads();
            await timeReport.retryQueuedUploads();
            await timeReport.retryQueuedUploads();

            expect(uploadTimeReport).toHaveBeenCalledTimes(1);
            expect(timeReport.getQueue()).toHaveLength(0);
        });

        it('resends a report after a failure with no response, then stops once accepted', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadTimeReport
                .mockResolvedValueOnce({ ok: false, errorKind: 'retryable' })
                .mockResolvedValueOnce({ ok: true });

            await timeReport.retryQueuedUploads();
            await timeReport.retryQueuedUploads();
            await timeReport.retryQueuedUploads();

            expect(uploadTimeReport).toHaveBeenCalledTimes(2);
            expect(timeReport.getQueue()).toHaveLength(0);
        });

        it('keeps a throttled report queued, backs its session off and does not count the attempt', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry({ uploadAttempts: 3 }));
            uploadTimeReport.mockResolvedValue({ ok: false, errorKind: 'throttled' });

            await timeReport.retryQueuedUploads();

            expect(noteThrottled).toHaveBeenCalledWith('a1b2c3d4-1a2b-4c3d-9e0f-112233445566');
            expect(timeReport.getQueue()).toEqual([
                expect.objectContaining({ id: 'report-1', uploadAttempts: 3 })
            ]);
        });

        it('never discards a report that keeps being throttled', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry({ uploadAttempts: 9 }));
            uploadTimeReport.mockResolvedValue({ ok: false, errorKind: 'throttled' });

            for (let cycle = 0; cycle < 12; cycle += 1) {
                await timeReport.retryQueuedUploads();
            }

            expect(timeReport.getQueue()).toEqual([
                expect.objectContaining({ id: 'report-1', uploadAttempts: 9 })
            ]);
        });

        it('skips the reports of a session that is backed off, leaving them queued', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            isBackedOff.mockReturnValue(true);

            await timeReport.retryQueuedUploads();

            expect(isBackedOff).toHaveBeenCalledWith('a1b2c3d4-1a2b-4c3d-9e0f-112233445566');
            expect(uploadTimeReport).not.toHaveBeenCalled();
            expect(timeReport.getQueue()).toHaveLength(1);
        });

        it('clears the backoff of a session once one of its reports is accepted', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadTimeReport.mockResolvedValue({ ok: true });

            await timeReport.retryQueuedUploads();

            expect(clearBackoff).toHaveBeenCalledWith('a1b2c3d4-1a2b-4c3d-9e0f-112233445566');
        });

        it('uploads other sessions while one is backed off', async () => {
            const timeReport = await loadService();
            const db = await getDb();
            insertPendingReport(db, queuedEntry({ id: 'report-1', clientSessionId: 'session-a' }));
            insertPendingReport(db, queuedEntry({ id: 'report-2', clientSessionId: 'session-b' }));
            isBackedOff.mockImplementation((id: unknown) => id === 'session-a');

            await timeReport.retryQueuedUploads();

            expect(uploadTimeReport).toHaveBeenCalledTimes(1);
            expect(uploadTimeReport).toHaveBeenCalledWith(
                'token-123',
                expect.objectContaining({ id: 'report-2' })
            );
        });

        it('holds the reports of a session the backend has not accepted yet, leaving them queued', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            isSessionSynced.mockReturnValue(false);

            await timeReport.retryQueuedUploads();

            expect(isSessionSynced).toHaveBeenCalledWith('a1b2c3d4-1a2b-4c3d-9e0f-112233445566');
            expect(uploadTimeReport).not.toHaveBeenCalled();
            expect(timeReport.getQueue()).toEqual([
                expect.objectContaining({ id: 'report-1', uploadAttempts: 0 })
            ]);
        });

        it('sends the reports of accepted sessions while another session is still held', async () => {
            const timeReport = await loadService();
            const db = await getDb();
            insertPendingReport(db, queuedEntry({ id: 'report-1', clientSessionId: 'session-a' }));
            insertPendingReport(db, queuedEntry({ id: 'report-2', clientSessionId: 'session-b' }));
            isSessionSynced.mockImplementation((id: unknown) => id === 'session-b');

            await timeReport.retryQueuedUploads();

            expect(uploadTimeReport).toHaveBeenCalledTimes(1);
            expect(uploadTimeReport).toHaveBeenCalledWith(
                'token-123',
                expect.objectContaining({ id: 'report-2' })
            );
        });

        it('sends the reports of a session once it has been accepted', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            isSessionSynced.mockReturnValue(false);

            await timeReport.retryQueuedUploads();
            isSessionSynced.mockReturnValue(true);
            await timeReport.retryQueuedUploads();

            expect(uploadTimeReport).toHaveBeenCalledTimes(1);
            expect(timeReport.getQueue()).toHaveLength(0);
        });

        it('discards only the reports of the given session', async () => {
            const timeReport = await loadService();
            const db = await getDb();
            insertPendingReport(db, queuedEntry({ id: 'report-1', clientSessionId: 'session-a' }));
            insertPendingReport(db, queuedEntry({ id: 'report-2', clientSessionId: 'session-b' }));
            insertPendingReport(db, queuedEntry({ id: 'report-3', clientSessionId: 'session-a' }));

            timeReport.discardSessionEntries('session-a');

            expect(timeReport.getQueue().map((entry) => entry.id)).toEqual(['report-2']);
        });

        it('does not flag the sync indicator for a freshly queued item awaiting the next heartbeat', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());

            expect((await loadTimeReportQueue()).getTimeReportQueueState()).toBe('idle');
        });

        it('flags the sync indicator only once an upload has actually failed', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadTimeReport.mockResolvedValue({ ok: false, errorKind: 'retryable' });

            await timeReport.retryQueuedUploads();

            expect((await loadTimeReportQueue()).getTimeReportQueueState()).toBe('pending');
        });

        it('discards an item once it exceeds the max upload attempts', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry({ uploadAttempts: 9 }));
            uploadTimeReport.mockResolvedValue({ ok: false, errorKind: 'retryable' });

            await timeReport.retryQueuedUploads();

            expect(timeReport.getQueue()).toHaveLength(0);
        });

        it('keeps an item past the max attempts while the failure is a signature rejection', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry({ uploadAttempts: 9 }));
            uploadTimeReport.mockResolvedValue({ ok: false, errorKind: 'signature' });

            await timeReport.retryQueuedUploads();

            expect(timeReport.getQueue()).toEqual([
                expect.objectContaining({ id: 'report-1', uploadAttempts: 10 })
            ]);
        });

        it('discards an item immediately when the server rejects it as invalid', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadTimeReport.mockResolvedValue({ ok: false, errorKind: 'rejected' });

            await timeReport.retryQueuedUploads();

            expect(timeReport.getQueue()).toHaveLength(0);
        });

        it('stops the whole tick and leaves the item queued on an account-level error', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadTimeReport.mockResolvedValue({ ok: false, errorKind: 'account' });

            await timeReport.retryQueuedUploads();

            expect(pauseAllSync).toHaveBeenCalled();
            expect(timeReport.getQueue()).toEqual([
                expect.objectContaining({ id: 'report-1', uploadAttempts: 0 })
            ]);
        });

        it('does not attempt uploads when nobody is signed in', async () => {
            const timeReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            readSession.mockReturnValue(null);

            await timeReport.retryQueuedUploads();

            expect(uploadTimeReport).not.toHaveBeenCalled();
            expect(timeReport.getQueue()).toHaveLength(1);
        });
    });

    describe('field shape', () => {
        it('persists nothing beyond the fields the queue declares', async () => {
            getTracking.mockReturnValue(trackingSession());
            elapsedOfOpenPeriodMs.mockReturnValue(REPORT_INTERVAL_MS);

            const timeReport = await loadService();

            timeReport.startTimeReportTimer();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

            expect(Object.keys(timeReport.getQueue()[0]).sort()).toEqual([
                'capturedAt',
                'clientSessionId',
                'elapsedMs',
                'id',
                'organizationSlug',
                'taskId',
                'uploadAttempts',
                'userId'
            ]);
        });
    });
});
