import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const USER_DATA_DIR = '/tmp/chronos-app-test-integrity-queues';
const DB_PATH = join(USER_DATA_DIR, 'chronos.sqlite3');
const INTERVAL_MS = 60_000;

const getTracking = vi.fn();
const elapsedOfOpenPeriodMs = vi.fn();
const readSession = vi.fn();
const uploadTimeReport = vi.fn();
const uploadActivityReport = vi.fn();
const uploadQueuedScreenshot = vi.fn();
const captureAllDisplays = vi.fn();
const takeIntervalActivity = vi.fn();

const reverse = (value: string) => value.split('').reverse().join('');

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(USER_DATA_DIR) },
    safeStorage: {
        isEncryptionAvailable: () => true,
        getSelectedStorageBackend: () => 'unknown',
        encryptString: (value: string) => Buffer.from(reverse(value)),
        decryptString: (value: Buffer) => reverse(value.toString())
    }
}));

vi.mock('@/main/services/tracking', () => ({
    getTracking: (...args: unknown[]) => getTracking(...args),
    elapsedOfOpenPeriodMs: (...args: unknown[]) => elapsedOfOpenPeriodMs(...args),
    isSessionSynced: () => true
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args)
}));

vi.mock('@/main/services/sync/account', () => ({ pauseAllSync: vi.fn() }));

vi.mock('@/main/services/idle', () => ({ setIdleThresholdMinutes: vi.fn() }));

vi.mock('@/main/ipc/tracking-events', () => ({ emitScreenshotCaptureWarning: vi.fn() }));

vi.mock('@/main/services/time-report/api', () => ({
    uploadTimeReport: (...args: unknown[]) => uploadTimeReport(...args)
}));

vi.mock('@/main/services/activity-report/api', () => ({
    uploadActivityReport: (...args: unknown[]) => uploadActivityReport(...args)
}));

vi.mock('@/main/services/activity', () => ({
    startActivitySampling: vi.fn(),
    stopActivitySampling: vi.fn(),
    takeIntervalActivity: (...args: unknown[]) => takeIntervalActivity(...args),
    hasFullSample: vi.fn().mockReturnValue(false)
}));

vi.mock('@/main/services/screenshot/capture', () => ({
    captureAllDisplays: (...args: unknown[]) => captureAllDisplays(...args)
}));

vi.mock('@/main/services/screenshot/api', () => ({
    fetchMonitoringSettings: vi.fn().mockResolvedValue({
        screenshotCapture: true,
        screenshotIntervalMinutes: 1,
        blurScreenshots: false,
        idleReminderMinutes: 5
    }),
    uploadQueuedScreenshot: (...args: unknown[]) => uploadQueuedScreenshot(...args)
}));

function trackingSession() {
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
        syncState: 'pending'
    };
}

async function getDb(): Promise<DatabaseSync> {
    const db = await import('@/main/services/db');

    return db.getDb();
}

function rowOf(db: DatabaseSync, table: string): Record<string, unknown> {
    return db.prepare(`SELECT * FROM ${table}`).get() as Record<string, unknown>;
}

function cleanup() {
    for (const suffix of ['', '-wal', '-shm']) {
        rmSync(`${DB_PATH}${suffix}`, { force: true });
    }

    rmSync(join(USER_DATA_DIR, 'integrity-key.dat'), { force: true });
    rmSync(join(USER_DATA_DIR, 'screenshots'), { recursive: true, force: true });
}

describe('queue integrity', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-04T13:00:00.000Z'));
        vi.spyOn(console, 'error').mockImplementation(() => {});

        for (const mock of [
            getTracking,
            elapsedOfOpenPeriodMs,
            readSession,
            uploadTimeReport,
            uploadActivityReport,
            uploadQueuedScreenshot,
            captureAllDisplays,
            takeIntervalActivity
        ]) {
            mock.mockReset();
        }

        getTracking.mockReturnValue(trackingSession());
        elapsedOfOpenPeriodMs.mockReturnValue(INTERVAL_MS);
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        uploadTimeReport.mockResolvedValue({ ok: false, errorKind: 'retryable' });
        uploadActivityReport.mockResolvedValue({ ok: false, errorKind: 'retryable' });
        uploadQueuedScreenshot.mockResolvedValue({ ok: false });
        captureAllDisplays.mockResolvedValue([{ displayIndex: 0, png: Buffer.from([1]) }]);
        takeIntervalActivity.mockReturnValue({
            mousePercent: 35,
            keyboardPercent: 20,
            keystrokes: 57,
            mouseMovements: 210,
            meetingApp: null
        });

        mkdirSync(join(USER_DATA_DIR, 'screenshots'), { recursive: true });
        cleanup();
        mkdirSync(join(USER_DATA_DIR, 'screenshots'), { recursive: true });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        cleanup();
    });

    describe('time reports', () => {
        async function persistOne() {
            vi.resetModules();
            const service = await import('@/main/services/time-report');

            service.startTimeReportTimer();
            await vi.advanceTimersByTimeAsync(INTERVAL_MS);

            return { service, db: await getDb() };
        }

        it('seals a persisted report', async () => {
            const { service, db } = await persistOne();

            expect(rowOf(db, 'tracked_time_reports').integrity).toMatch(/^[0-9a-f]{64}$/);
            expect(service.getQueue()).toHaveLength(1);
        });

        it('discards a report whose elapsed time was edited and never uploads it', async () => {
            const { service, db } = await persistOne();

            db.exec('UPDATE tracked_time_reports SET elapsed_ms = 36000000');

            expect(service.getQueue()).toHaveLength(0);
            expect(db.prepare('SELECT COUNT(*) AS n FROM tracked_time_reports').get()?.n).toBe(0);

            uploadTimeReport.mockClear();
            await service.retryQueuedUploads();

            expect(uploadTimeReport).not.toHaveBeenCalled();
        });

        it('discards a report inserted straight into the database', async () => {
            const { service, db } = await persistOne();

            db.prepare(
                `INSERT INTO tracked_time_reports (
                    id, client_session_id, organization_slug, task_id, user_id,
                    captured_at, elapsed_ms, upload_attempts
                ) VALUES ('forged', 's1', 'atlas-labs', 501, 'member-1',
                    '2026-09-04T13:00:00.000Z', 36000000, 0)`
            ).run();

            expect(service.getQueue().map((entry) => entry.id)).not.toContain('forged');
            expect(
                db
                    .prepare(`SELECT COUNT(*) AS n FROM tracked_time_reports WHERE id = 'forged'`)
                    .get()?.n
            ).toBe(0);
        });

        it('discards a report the backend rejects as a bad signature and never retries it', async () => {
            const { service, db } = await persistOne();

            uploadTimeReport.mockReset();
            uploadTimeReport.mockResolvedValue({ ok: false, errorKind: 'rejected' });

            await service.retryQueuedUploads();
            await service.retryQueuedUploads();

            expect(uploadTimeReport).toHaveBeenCalledTimes(1);
            expect(db.prepare('SELECT COUNT(*) AS n FROM tracked_time_reports').get()?.n).toBe(0);
        });

        it('keeps a report intact after its upload attempts change', async () => {
            const { service, db } = await persistOne();

            await service.retryQueuedUploads();

            expect(rowOf(db, 'tracked_time_reports').upload_attempts).toBeGreaterThan(0);
            expect(service.getQueue()).toHaveLength(1);
        });
    });

    describe('activity reports', () => {
        async function persistOne() {
            vi.resetModules();
            const service = await import('@/main/services/activity-report');

            service.startActivityReportTimer();
            await vi.advanceTimersByTimeAsync(INTERVAL_MS);

            return { service, db: await getDb() };
        }

        it('seals a persisted report', async () => {
            const { service, db } = await persistOne();

            expect(rowOf(db, 'activities').integrity).toMatch(/^[0-9a-f]{64}$/);
            expect(service.getQueue()).toHaveLength(1);
        });

        it('discards a report whose counters were edited and never uploads it', async () => {
            const { service, db } = await persistOne();

            db.exec('UPDATE activities SET mouse_activity_percent = 100');

            expect(service.getQueue()).toHaveLength(0);
            expect(db.prepare('SELECT COUNT(*) AS n FROM activities').get()?.n).toBe(0);

            uploadActivityReport.mockClear();
            await service.retryQueuedUploads();

            expect(uploadActivityReport).not.toHaveBeenCalled();
        });

        it('discards a report whose raw counts were edited', async () => {
            const { service, db } = await persistOne();

            db.exec('UPDATE activities SET keystrokes = 999999');

            expect(service.getQueue()).toHaveLength(0);
        });
    });

    describe('screenshots', () => {
        async function persistOne() {
            vi.resetModules();
            const service = await import('@/main/services/screenshot');

            service.setMainWindowProvider(() => null);
            service.startCaptureTimer();
            await vi.advanceTimersByTimeAsync(INTERVAL_MS);

            return { service, db: await getDb() };
        }

        it('seals a persisted capture', async () => {
            const { service, db } = await persistOne();

            expect(rowOf(db, 'screenshots').integrity).toMatch(/^[0-9a-f]{64}$/);
            expect(service.getQueue()).toHaveLength(1);
        });

        it('discards a capture whose timestamp was edited, with its file, and never uploads it', async () => {
            const { service, db } = await persistOne();
            const filePath = rowOf(db, 'screenshots').file_path as string;

            db.exec(`UPDATE screenshots SET captured_at = '2026-09-04T09:00:00.000Z'`);

            expect(service.getQueue()).toHaveLength(0);
            expect(db.prepare('SELECT COUNT(*) AS n FROM screenshots').get()?.n).toBe(0);
            expect(existsSync(filePath)).toBe(false);

            uploadQueuedScreenshot.mockClear();
            await service.retryQueuedUploads();

            expect(uploadQueuedScreenshot).not.toHaveBeenCalled();
        });
    });
});
