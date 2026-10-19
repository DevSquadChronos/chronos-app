import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { QueuedTimeReport } from '@/contracts/time-report';

const USER_DATA_DIR = '/tmp/dtt-app-test-time-report';
const DB_PATH = join(USER_DATA_DIR, 'chronos.sqlite3');
const REPORT_INTERVAL_MS = 60_000;

const getTracking = vi.fn();
const readSession = vi.fn();
const pauseAllSync = vi.fn();
const uploadTimeReport = vi.fn();
const elapsedOfOpenPeriodMs = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(USER_DATA_DIR) }
}));

vi.mock('@/main/services/tracking', () => ({
    getTracking: (...args: unknown[]) => getTracking(...args),
    elapsedOfOpenPeriodMs: (...args: unknown[]) => elapsedOfOpenPeriodMs(...args)
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args)
}));

vi.mock('@/main/services/sync/account', () => ({
    pauseAllSync: (...args: unknown[]) => pauseAllSync(...args)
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

        getTracking.mockReturnValue(null);
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        uploadTimeReport.mockResolvedValue({ ok: true });
        elapsedOfOpenPeriodMs.mockReturnValue(0);

        mkdirSync(USER_DATA_DIR, { recursive: true });
        for (const suffix of ['', '-wal', '-shm']) rmSync(`${DB_PATH}${suffix}`, { force: true });
    });

    afterEach(() => {
        vi.useRealTimers();
        for (const suffix of ['', '-wal', '-shm']) rmSync(`${DB_PATH}${suffix}`, { force: true });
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
