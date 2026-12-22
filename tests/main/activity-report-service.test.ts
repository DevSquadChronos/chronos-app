import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueuedActivityReport } from '@/contracts/activity';

const USER_DATA_DIR = '/tmp/chronos-app-test-activity-report';
const DB_PATH = join(USER_DATA_DIR, 'chronos.sqlite3');
const REPORT_INTERVAL_MS = 60_000;

const getTracking = vi.fn();
const readSession = vi.fn();
const pauseAllSync = vi.fn();
const uploadActivityReport = vi.fn();
const startActivitySampling = vi.fn();
const stopActivitySampling = vi.fn();
const takeIntervalActivity = vi.fn();
const hasFullSample = vi.fn();
const isSessionSynced = vi.fn();
const isBackedOff = vi.fn();
const noteThrottled = vi.fn();
const clearBackoff = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(USER_DATA_DIR) }
}));

vi.mock('@/main/services/tracking', () => ({
    getTracking: (...args: unknown[]) => getTracking(...args),
    isSessionSynced: (...args: unknown[]) => isSessionSynced(...args)
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args)
}));

vi.mock('@/main/services/sync/account', () => ({
    pauseAllSync: (...args: unknown[]) => pauseAllSync(...args)
}));

vi.mock('@/main/services/activity', () => ({
    startActivitySampling: (...args: unknown[]) => startActivitySampling(...args),
    stopActivitySampling: (...args: unknown[]) => stopActivitySampling(...args),
    takeIntervalActivity: (...args: unknown[]) => takeIntervalActivity(...args),
    hasFullSample: (...args: unknown[]) => hasFullSample(...args)
}));

vi.mock('@/main/services/sync/backoff', () => ({
    isBackedOff: (...args: unknown[]) => isBackedOff(...args),
    noteThrottled: (...args: unknown[]) => noteThrottled(...args),
    clearBackoff: (...args: unknown[]) => clearBackoff(...args)
}));

vi.mock('@/main/services/activity-report/api', () => ({
    uploadActivityReport: (...args: unknown[]) => uploadActivityReport(...args)
}));

async function loadService() {
    vi.resetModules();

    return import('@/main/services/activity-report');
}

async function getDb(): Promise<DatabaseSync> {
    const db = await import('@/main/services/db');

    return db.getDb();
}

async function loadActivityQueue() {
    return import('@/main/services/sync/activity-queue');
}

function insertPendingReport(db: DatabaseSync, entry: QueuedActivityReport): void {
    db.prepare(
        `INSERT INTO activities (
            id, client_session_id, organization_slug, task_id, user_id,
            captured_at, mouse_activity_percent, keyboard_activity_percent,
            keystrokes, mouse_movements, meeting_app, upload_attempts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
        entry.id,
        entry.clientSessionId,
        entry.organizationSlug,
        entry.taskId,
        entry.userId,
        entry.capturedAt,
        entry.mouseActivityPercent,
        entry.keyboardActivityPercent,
        entry.keystrokes,
        entry.mouseMovements,
        entry.meetingApp,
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

function queuedEntry(overrides: Partial<QueuedActivityReport> = {}): QueuedActivityReport {
    return {
        id: 'report-1',
        clientSessionId: 'a1b2c3d4-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'atlas-labs',
        taskId: 501,
        userId: 'member-1',
        capturedAt: '2026-09-04T13:00:00.000Z',
        mouseActivityPercent: 40,
        keyboardActivityPercent: 40,
        keystrokes: 57,
        mouseMovements: 210,
        meetingApp: null,
        uploadAttempts: 0,
        ...overrides
    };
}

describe('activity report service', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-04T13:00:00.000Z'));

        getTracking.mockReset();
        readSession.mockReset();
        pauseAllSync.mockReset();
        uploadActivityReport.mockReset();
        startActivitySampling.mockReset();
        stopActivitySampling.mockReset();
        takeIntervalActivity.mockReset();
        hasFullSample.mockReset();
        isSessionSynced.mockReset();
        isSessionSynced.mockReturnValue(true);
        isBackedOff.mockReset();
        noteThrottled.mockReset();
        clearBackoff.mockReset();
        isBackedOff.mockReturnValue(false);

        getTracking.mockReturnValue(null);
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        uploadActivityReport.mockResolvedValue({ ok: true });
        takeIntervalActivity.mockReturnValue(null);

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
        it('starts sampling and reports nothing until the first interval elapses', async () => {
            const activityReport = await loadService();

            activityReport.startActivityReportTimer();

            expect(startActivitySampling).toHaveBeenCalledTimes(1);
            expect(activityReport.getQueue()).toHaveLength(0);
        });

        it('persists a report once per interval while a session is running', async () => {
            getTracking.mockReturnValue(trackingSession());
            takeIntervalActivity.mockReturnValue({
                mousePercent: 35,
                keyboardPercent: 20,
                keystrokes: 7,
                mouseMovements: 9,
                meetingApp: null
            });

            const activityReport = await loadService();

            activityReport.startActivityReportTimer();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

            expect(activityReport.getQueue()).toEqual([
                expect.objectContaining({
                    mouseActivityPercent: 35,
                    keyboardActivityPercent: 20,
                    uploadAttempts: 0
                })
            ]);
        });

        it('drains the sample window without persisting when no session is running', async () => {
            takeIntervalActivity.mockReturnValue({
                mousePercent: 20,
                keyboardPercent: 20,
                keystrokes: 7,
                mouseMovements: 9,
                meetingApp: null
            });

            const activityReport = await loadService();

            activityReport.startActivityReportTimer();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

            expect(takeIntervalActivity).toHaveBeenCalled();
            expect(activityReport.getQueue()).toHaveLength(0);
        });

        it('drains the sample window without persisting while paused', async () => {
            getTracking.mockReturnValue(trackingSession({ status: 'paused' }));
            takeIntervalActivity.mockReturnValue({
                mousePercent: 20,
                keyboardPercent: 20,
                keystrokes: 7,
                mouseMovements: 9,
                meetingApp: null
            });

            const activityReport = await loadService();

            activityReport.startActivityReportTimer();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

            expect(activityReport.getQueue()).toHaveLength(0);
        });

        it('flushes the in-flight window and stops sampling when the timer stops', async () => {
            getTracking.mockReturnValue(trackingSession());
            takeIntervalActivity.mockReturnValue({
                mousePercent: 15,
                keyboardPercent: 5,
                keystrokes: 7,
                mouseMovements: 9,
                meetingApp: null
            });

            const activityReport = await loadService();

            activityReport.startActivityReportTimer();
            activityReport.stopActivityReportTimer();

            expect(activityReport.getQueue()).toEqual([
                expect.objectContaining({ mouseActivityPercent: 15, keyboardActivityPercent: 5 })
            ]);
            expect(stopActivitySampling).toHaveBeenCalled();
        });

        it('stops the recurring tick once the timer is stopped', async () => {
            getTracking.mockReturnValue(trackingSession());
            takeIntervalActivity.mockReturnValue({
                mousePercent: 10,
                keyboardPercent: 10,
                keystrokes: 7,
                mouseMovements: 9,
                meetingApp: null
            });

            const activityReport = await loadService();

            activityReport.startActivityReportTimer();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);
            activityReport.stopActivityReportTimer();

            takeIntervalActivity.mockClear();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS * 3);

            expect(takeIntervalActivity).not.toHaveBeenCalled();
        });
    });

    describe('reportNowFor (task switch while running)', () => {
        it('attributes the flush to the given session rather than the current one', async () => {
            const closed = trackingSession({ clientSessionId: 'closed-session', taskId: 501 });
            getTracking.mockReturnValue(trackingSession({ clientSessionId: 'opened-session' }));
            takeIntervalActivity.mockReturnValue({
                mousePercent: 25,
                keyboardPercent: 30,
                keystrokes: 7,
                mouseMovements: 9,
                meetingApp: null
            });

            const activityReport = await loadService();

            activityReport.reportNowFor(closed);

            expect(activityReport.getQueue()).toEqual([
                expect.objectContaining({
                    clientSessionId: 'closed-session',
                    mouseActivityPercent: 25,
                    keyboardActivityPercent: 30
                })
            ]);
        });

        it('does nothing when there is no accumulated activity to flush', async () => {
            takeIntervalActivity.mockReturnValue(null);

            const activityReport = await loadService();

            activityReport.reportNowFor(trackingSession());

            expect(activityReport.getQueue()).toHaveLength(0);
        });
    });

    describe('reportBeforeCapture (screenshot about to be taken)', () => {
        it('flushes the open interval once it covers a full sample', async () => {
            getTracking.mockReturnValue(trackingSession());
            hasFullSample.mockReturnValue(true);
            takeIntervalActivity.mockReturnValue({
                mousePercent: 40,
                keyboardPercent: 60,
                keystrokes: 12,
                mouseMovements: 30,
                meetingApp: null
            });

            const activityReport = await loadService();

            activityReport.reportBeforeCapture(trackingSession());

            expect(activityReport.getQueue()).toEqual([
                expect.objectContaining({ keystrokes: 12, mouseMovements: 30 })
            ]);
        });

        it('leaves an interval shorter than a sample for the next report', async () => {
            getTracking.mockReturnValue(trackingSession());
            hasFullSample.mockReturnValue(false);
            takeIntervalActivity.mockReturnValue({
                mousePercent: 0,
                keyboardPercent: 0,
                keystrokes: null,
                mouseMovements: null,
                meetingApp: null
            });

            const activityReport = await loadService();

            activityReport.reportBeforeCapture(trackingSession());

            expect(takeIntervalActivity).not.toHaveBeenCalled();
            expect(activityReport.getQueue()).toHaveLength(0);
        });
    });

    describe('durable queue recovery', () => {
        it("counts only the given member's queued reports (DTT-360)", async () => {
            const activityReport = await loadService();
            const db = await getDb();

            insertPendingReport(db, queuedEntry());
            insertPendingReport(db, queuedEntry({ id: 'report-2', userId: 'member-2' }));

            expect(activityReport.countQueue('member-1')).toBe(1);
            expect(activityReport.countQueue('member-3')).toBe(0);
        });

        it('recovers a queue previously persisted to the db', async () => {
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());

            expect(activityReport.getQueue()).toEqual([queuedEntry()]);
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
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadActivityReport.mockResolvedValue({ ok: true });

            await activityReport.retryQueuedUploads();

            expect(uploadActivityReport).toHaveBeenCalledWith(
                'token-123',
                expect.objectContaining({ id: 'report-1' })
            );
            expect(activityReport.getQueue()).toHaveLength(0);
        });

        it('keeps a failed upload queued and increments its attempt count', async () => {
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadActivityReport.mockResolvedValue({ ok: false, errorKind: 'retryable' });

            await activityReport.retryQueuedUploads();

            expect(activityReport.getQueue()).toEqual([
                expect.objectContaining({ id: 'report-1', uploadAttempts: 1 })
            ]);

            await activityReport.retryQueuedUploads();

            expect(uploadActivityReport).toHaveBeenCalledTimes(2);
            expect(activityReport.getQueue()).toEqual([
                expect.objectContaining({ id: 'report-1', uploadAttempts: 2 })
            ]);
        });

        it('never resends a report the backend accepted', async () => {
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadActivityReport.mockResolvedValue({ ok: true });

            await activityReport.retryQueuedUploads();
            await activityReport.retryQueuedUploads();

            expect(uploadActivityReport).toHaveBeenCalledTimes(1);
            expect(activityReport.getQueue()).toHaveLength(0);
        });

        it('keeps a throttled report queued, backs its session off and does not count the attempt', async () => {
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry({ uploadAttempts: 2 }));
            uploadActivityReport.mockResolvedValue({ ok: false, errorKind: 'throttled' });

            await activityReport.retryQueuedUploads();

            expect(noteThrottled).toHaveBeenCalledWith('a1b2c3d4-1a2b-4c3d-9e0f-112233445566');
            expect(activityReport.getQueue()).toEqual([
                expect.objectContaining({ id: 'report-1', uploadAttempts: 2 })
            ]);
        });

        it('skips the reports of a session that is backed off, leaving them queued', async () => {
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            isBackedOff.mockReturnValue(true);

            await activityReport.retryQueuedUploads();

            expect(isBackedOff).toHaveBeenCalledWith('a1b2c3d4-1a2b-4c3d-9e0f-112233445566');
            expect(uploadActivityReport).not.toHaveBeenCalled();
            expect(activityReport.getQueue()).toHaveLength(1);
        });

        it('clears the backoff of a session once one of its reports is accepted', async () => {
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadActivityReport.mockResolvedValue({ ok: true });

            await activityReport.retryQueuedUploads();

            expect(clearBackoff).toHaveBeenCalledWith('a1b2c3d4-1a2b-4c3d-9e0f-112233445566');
        });

        it('holds the reports of a session the backend has not accepted yet, leaving them queued', async () => {
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            isSessionSynced.mockReturnValue(false);

            await activityReport.retryQueuedUploads();

            expect(isSessionSynced).toHaveBeenCalledWith('a1b2c3d4-1a2b-4c3d-9e0f-112233445566');
            expect(uploadActivityReport).not.toHaveBeenCalled();
            expect(activityReport.getQueue()).toHaveLength(1);
        });

        it('sends the reports of accepted sessions while another session is still held', async () => {
            const activityReport = await loadService();
            const db = await getDb();
            insertPendingReport(db, queuedEntry({ id: 'report-1', clientSessionId: 'session-a' }));
            insertPendingReport(db, queuedEntry({ id: 'report-2', clientSessionId: 'session-b' }));
            isSessionSynced.mockImplementation((id: unknown) => id === 'session-b');

            await activityReport.retryQueuedUploads();

            expect(uploadActivityReport).toHaveBeenCalledTimes(1);
            expect(uploadActivityReport).toHaveBeenCalledWith(
                'token-123',
                expect.objectContaining({ id: 'report-2' })
            );
        });

        it('discards only the reports of the given session', async () => {
            const activityReport = await loadService();
            const db = await getDb();
            insertPendingReport(db, queuedEntry({ id: 'report-1', clientSessionId: 'session-a' }));
            insertPendingReport(db, queuedEntry({ id: 'report-2', clientSessionId: 'session-b' }));

            activityReport.discardSessionEntries('session-a');

            expect(activityReport.getQueue().map((entry) => entry.id)).toEqual(['report-2']);
        });

        it('does not flag the sync indicator for a freshly queued item awaiting the next heartbeat', async () => {
            await loadService();
            insertPendingReport(await getDb(), queuedEntry());

            expect((await loadActivityQueue()).getActivityQueueState()).toBe('idle');
        });

        it('flags the sync indicator only once an upload has actually failed', async () => {
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadActivityReport.mockResolvedValue({ ok: false, errorKind: 'retryable' });

            await activityReport.retryQueuedUploads();

            expect((await loadActivityQueue()).getActivityQueueState()).toBe('pending');
        });

        it('keeps retrying a retryable failure indefinitely, past any attempt count', async () => {
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry({ uploadAttempts: 9 }));
            uploadActivityReport.mockResolvedValue({ ok: false, errorKind: 'retryable' });

            await activityReport.retryQueuedUploads();

            expect(activityReport.getQueue()).toEqual([
                expect.objectContaining({ id: 'report-1', uploadAttempts: 10 })
            ]);
        });

        it('discards an item immediately when the server rejects it as invalid', async () => {
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadActivityReport.mockResolvedValue({ ok: false, errorKind: 'rejected' });

            await activityReport.retryQueuedUploads();

            expect(activityReport.getQueue()).toHaveLength(0);
        });

        it('stops the whole tick and leaves the item queued on an account-level error', async () => {
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            uploadActivityReport.mockResolvedValue({ ok: false, errorKind: 'account' });

            await activityReport.retryQueuedUploads();

            expect(pauseAllSync).toHaveBeenCalled();
            expect(activityReport.getQueue()).toEqual([
                expect.objectContaining({ id: 'report-1', uploadAttempts: 0 })
            ]);
        });

        it('does not attempt uploads when nobody is signed in', async () => {
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());
            readSession.mockReturnValue(null);

            await activityReport.retryQueuedUploads();

            expect(uploadActivityReport).not.toHaveBeenCalled();
            expect(activityReport.getQueue()).toHaveLength(1);
        });
    });

    describe('hasPendingActivity (activity before screenshot)', () => {
        it('reports queued samples of the session captured up to the given instant', async () => {
            const activityReport = await loadService();
            insertPendingReport(await getDb(), queuedEntry());

            expect(
                activityReport.hasPendingActivity(
                    'a1b2c3d4-1a2b-4c3d-9e0f-112233445566',
                    '2026-09-04T13:00:00.000Z'
                )
            ).toBe(true);
        });

        it('ignores samples captured after the instant or from another session', async () => {
            const activityReport = await loadService();
            const db = await getDb();
            insertPendingReport(db, queuedEntry({ capturedAt: '2026-09-04T13:05:00.000Z' }));
            insertPendingReport(db, queuedEntry({ id: 'report-2', clientSessionId: 'other' }));

            expect(
                activityReport.hasPendingActivity(
                    'a1b2c3d4-1a2b-4c3d-9e0f-112233445566',
                    '2026-09-04T13:01:00.000Z'
                )
            ).toBe(false);
            expect(
                activityReport.hasPendingActivity(
                    'a1b2c3d4-1a2b-4c3d-9e0f-112233445566',
                    '2026-09-04T13:05:00.000Z'
                )
            ).toBe(true);
        });
    });

    describe('meeting app', () => {
        it.each(['zoom', null] as const)(
            'persists the meeting app of the minute (%s) and queues it for upload',
            async (meetingApp) => {
                getTracking.mockReturnValue(trackingSession());
                takeIntervalActivity.mockReturnValue({
                    mousePercent: 0,
                    keyboardPercent: 0,
                    keystrokes: 0,
                    mouseMovements: 0,
                    meetingApp
                });

                const activityReport = await loadService();

                activityReport.startActivityReportTimer();
                await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

                expect(activityReport.getQueue()).toEqual([
                    expect.objectContaining({ meetingApp })
                ]);
            }
        );

        it('reads a queued row written before the column existed as no meeting', async () => {
            const activityReport = await loadService();

            insertPendingReport(await getDb(), queuedEntry());

            expect(activityReport.getQueue()).toEqual([
                expect.objectContaining({ id: 'report-1', meetingApp: null })
            ]);
        });
    });

    describe('field shape', () => {
        it('persists nothing beyond the fields the queue declares', async () => {
            getTracking.mockReturnValue(trackingSession());
            takeIntervalActivity.mockReturnValue({
                mousePercent: 10,
                keyboardPercent: 10,
                keystrokes: 7,
                mouseMovements: 9,
                meetingApp: null
            });

            const activityReport = await loadService();

            activityReport.startActivityReportTimer();
            await vi.advanceTimersByTimeAsync(REPORT_INTERVAL_MS);

            expect(Object.keys(activityReport.getQueue()[0]).sort()).toEqual([
                'capturedAt',
                'clientSessionId',
                'id',
                'keyboardActivityPercent',
                'keystrokes',
                'meetingApp',
                'mouseActivityPercent',
                'mouseMovements',
                'organizationSlug',
                'taskId',
                'uploadAttempts',
                'userId'
            ]);
        });
    });
});
