import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueuedScreenshot } from '@/contracts/screenshots';

const USER_DATA_DIR = '/tmp/chronos-app-test-screenshot';
const DB_PATH = join(USER_DATA_DIR, 'chronos.sqlite3');
const SCREENSHOTS_DIR = join(USER_DATA_DIR, 'screenshots');
const DEFAULT_INTERVAL_MS = 60_000;

const captureAllDisplays = vi.fn();
const getTracking = vi.fn();
const readSession = vi.fn();
const fetchMonitoringSettings = vi.fn();
const uploadQueuedScreenshot = vi.fn();
const webContentsExecuteJavaScript = vi.fn();
const emitScreenshotCaptureWarning = vi.fn();
const setIdleThresholdMinutes = vi.fn();
const isSessionSynced = vi.fn();
const isBackedOff = vi.fn();
const noteThrottled = vi.fn();
const clearBackoff = vi.fn();
const hasPendingActivity = vi.fn();
const reportBeforeCapture = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(USER_DATA_DIR) }
}));

const fakeWindow = {
    isDestroyed: () => false,
    webContents: {
        executeJavaScript: (...args: unknown[]) => webContentsExecuteJavaScript(...args)
    }
};

vi.mock('@/main/services/tracking', () => ({
    getTracking: (...args: unknown[]) => getTracking(...args),
    isSessionSynced: (...args: unknown[]) => isSessionSynced(...args)
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args)
}));

vi.mock('@/main/services/idle', () => ({
    setIdleThresholdMinutes: (...args: unknown[]) => setIdleThresholdMinutes(...args)
}));

vi.mock('@/main/services/screenshot/capture', () => ({
    captureAllDisplays: (...args: unknown[]) => captureAllDisplays(...args)
}));

vi.mock('@/main/services/sync/backoff', () => ({
    isBackedOff: (...args: unknown[]) => isBackedOff(...args),
    noteThrottled: (...args: unknown[]) => noteThrottled(...args),
    clearBackoff: (...args: unknown[]) => clearBackoff(...args)
}));

vi.mock('@/main/services/activity-report', () => ({
    hasPendingActivity: (...args: unknown[]) => hasPendingActivity(...args),
    reportBeforeCapture: (...args: unknown[]) => reportBeforeCapture(...args)
}));

vi.mock('@/main/services/screenshot/api', () => ({
    fetchMonitoringSettings: (...args: unknown[]) => fetchMonitoringSettings(...args),
    uploadQueuedScreenshot: (...args: unknown[]) => uploadQueuedScreenshot(...args)
}));

vi.mock('@/main/ipc/tracking-events', () => ({
    emitScreenshotCaptureWarning: (...args: unknown[]) => emitScreenshotCaptureWarning(...args)
}));

async function loadService() {
    vi.resetModules();
    const service = await import('@/main/services/screenshot');
    service.setMainWindowProvider(() => fakeWindow as never);

    return service;
}

async function getDb(): Promise<DatabaseSync> {
    const db = await import('@/main/services/db');

    return db.getDb();
}

function insertPendingScreenshot(db: DatabaseSync, entry: QueuedScreenshot): void {
    db.prepare(
        `INSERT INTO screenshots (
            id, client_session_id, organization_slug, task_id, user_id,
            captured_at, display_index, file_path, upload_attempts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
        entry.id,
        entry.clientSessionId,
        entry.organizationSlug,
        entry.taskId,
        entry.userId,
        entry.capturedAt,
        entry.displayIndex,
        entry.filePath,
        entry.uploadAttempts
    );
}

async function loadMediaQueue() {
    return import('@/main/services/sync/media-queue');
}

function fakeCapture(displayIndex: number, byte: number) {
    return { displayIndex, png: Buffer.from([byte]) };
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

function queuedEntry(overrides: Partial<QueuedScreenshot> = {}): QueuedScreenshot {
    return {
        id: 'shot-1',
        clientSessionId: 'a1b2c3d4-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'atlas-labs',
        taskId: 501,
        userId: 'member-1',
        capturedAt: '2026-09-04T13:00:00.000Z',
        displayIndex: 0,
        filePath: join(SCREENSHOTS_DIR, 'shot-1.png'),
        uploadAttempts: 0,
        ...overrides
    };
}

function clearDir(dir: string) {
    if (!existsSync(dir)) {
        return;
    }

    for (const file of readdirSync(dir)) {
        rmSync(join(dir, file), { force: true });
    }
}

async function flushMicrotasks(): Promise<void> {
    for (let i = 0; i < 10; i += 1) {
        await Promise.resolve();
    }
}

async function startTimer(screenshot: { startCaptureTimer(): void }): Promise<void> {
    screenshot.startCaptureTimer();
    await flushMicrotasks();
}

describe('screenshot service', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-04T13:00:00.000Z'));

        captureAllDisplays.mockReset();
        getTracking.mockReset();
        readSession.mockReset();
        fetchMonitoringSettings.mockReset();
        uploadQueuedScreenshot.mockReset();
        webContentsExecuteJavaScript.mockReset();
        emitScreenshotCaptureWarning.mockReset();
        setIdleThresholdMinutes.mockReset();
        isSessionSynced.mockReset();
        isSessionSynced.mockReturnValue(true);
        isBackedOff.mockReset();
        noteThrottled.mockReset();
        clearBackoff.mockReset();
        isBackedOff.mockReturnValue(false);
        hasPendingActivity.mockReset();
        hasPendingActivity.mockReturnValue(false);
        reportBeforeCapture.mockReset();

        captureAllDisplays.mockResolvedValue([fakeCapture(0, 1)]);
        getTracking.mockReturnValue(null);
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        fetchMonitoringSettings.mockResolvedValue({
            screenshotCapture: true,
            screenshotIntervalMinutes: 1,
            blurScreenshots: false,
            idleReminderMinutes: 5
        });
        uploadQueuedScreenshot.mockResolvedValue({ ok: true });
        webContentsExecuteJavaScript.mockResolvedValue(Buffer.from('blurred').toString('base64'));

        mkdirSync(SCREENSHOTS_DIR, { recursive: true });

        for (const suffix of ['', '-wal', '-shm']) {
            rmSync(`${DB_PATH}${suffix}`, { force: true });
        }

        clearDir(SCREENSHOTS_DIR);
    });

    afterEach(() => {
        vi.useRealTimers();

        for (const suffix of ['', '-wal', '-shm']) {
            rmSync(`${DB_PATH}${suffix}`, { force: true });
        }

        clearDir(SCREENSHOTS_DIR);
    });

    describe('idle threshold (DTT-101)', () => {
        it('hands the organization idle reminder to the watcher when a session starts', async () => {
            getTracking.mockReturnValue(trackingSession());
            fetchMonitoringSettings.mockResolvedValue({
                screenshotCapture: true,
                screenshotIntervalMinutes: 10,
                blurScreenshots: false,
                idleReminderMinutes: 3
            });

            const screenshot = await loadService();

            await startTimer(screenshot);

            expect(setIdleThresholdMinutes).toHaveBeenCalledWith(3);
        });

        it('refreshes the threshold from an upload response', async () => {
            getTracking.mockReturnValue(trackingSession());
            uploadQueuedScreenshot.mockResolvedValue({
                ok: true,
                settings: {
                    screenshotCapture: true,
                    screenshotIntervalMinutes: 1,
                    blurScreenshots: false,
                    idleReminderMinutes: 15
                }
            });

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
            await screenshot.retryQueuedUploads();

            expect(setIdleThresholdMinutes).toHaveBeenCalledWith(15);
        });

        it('leaves the threshold in force when the settings cannot be read', async () => {
            getTracking.mockReturnValue(trackingSession());
            fetchMonitoringSettings.mockResolvedValue(null);

            const screenshot = await loadService();

            await startTimer(screenshot);

            expect(setIdleThresholdMinutes).not.toHaveBeenCalled();
        });
    });

    describe('capture (US1)', () => {
        it('captures nothing when there is no active tracking session', async () => {
            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(captureAllDisplays).not.toHaveBeenCalled();
            expect(screenshot.getQueue()).toHaveLength(0);
        });

        it('captures nothing while the session is paused', async () => {
            getTracking.mockReturnValue(trackingSession({ status: 'paused' }));

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(captureAllDisplays).not.toHaveBeenCalled();
            expect(screenshot.getQueue()).toHaveLength(0);
        });

        it('captures nothing when the org has disabled screenshot capture', async () => {
            getTracking.mockReturnValue(trackingSession());
            fetchMonitoringSettings.mockResolvedValue({
                screenshotCapture: false,
                screenshotIntervalMinutes: 1
            });

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(captureAllDisplays).not.toHaveBeenCalled();
            expect(screenshot.isScreenshotCaptureEnabled()).toBe(false);
        });

        it('captures one screenshot per connected display, tagged with task/member/timestamp/display index', async () => {
            captureAllDisplays.mockResolvedValue([fakeCapture(0, 1), fakeCapture(1, 2)]);
            getTracking.mockReturnValue(trackingSession());
            uploadQueuedScreenshot.mockResolvedValue({ ok: false });

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            const queue = screenshot.getQueue();

            expect(queue).toHaveLength(2);
            expect(queue[0]).toMatchObject({
                clientSessionId: 'a1b2c3d4-1a2b-4c3d-9e0f-112233445566',
                organizationSlug: 'atlas-labs',
                taskId: 501,
                userId: 'member-1',
                capturedAt: '2026-09-04T13:01:00.000Z',
                displayIndex: 0
            });
            expect(queue[1]).toMatchObject({ displayIndex: 1 });
            expect(existsSync(queue[0].filePath)).toBe(true);
            expect(existsSync(queue[1].filePath)).toBe(true);
        });

        it('flushes the open activity sample of the session before capturing', async () => {
            getTracking.mockReturnValue(trackingSession());
            uploadQueuedScreenshot.mockResolvedValue({ ok: false });

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(reportBeforeCapture).toHaveBeenCalledWith(
                expect.objectContaining({ clientSessionId: 'a1b2c3d4-1a2b-4c3d-9e0f-112233445566' })
            );
            expect(reportBeforeCapture.mock.invocationCallOrder[0]).toBeLessThan(
                captureAllDisplays.mock.invocationCallOrder[0]
            );
        });

        it('stops capturing immediately once the timer is stopped (pause)', async () => {
            getTracking.mockReturnValue(trackingSession());
            uploadQueuedScreenshot.mockResolvedValue({ ok: false });

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
            expect(screenshot.getQueue()).toHaveLength(1);

            screenshot.stopCaptureTimer();
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS * 5);

            expect(screenshot.getQueue()).toHaveLength(1);
        });

        it('follows the capture setting on each refresh while the timer runs', async () => {
            getTracking.mockReturnValue(trackingSession());
            uploadQueuedScreenshot.mockResolvedValue({ ok: false });

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
            expect(captureAllDisplays).toHaveBeenCalledTimes(1);

            fetchMonitoringSettings.mockResolvedValue({
                screenshotCapture: false,
                screenshotIntervalMinutes: 1
            });
            await screenshot.refreshScreenshotSettings();
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
            expect(captureAllDisplays).toHaveBeenCalledTimes(1);

            fetchMonitoringSettings.mockResolvedValue({
                screenshotCapture: true,
                screenshotIntervalMinutes: 1
            });
            await screenshot.refreshScreenshotSettings();
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
            expect(captureAllDisplays).toHaveBeenCalledTimes(2);
        });

        it('refreshes the settings of the organization being tracked', async () => {
            getTracking.mockReturnValue(trackingSession({ organizationSlug: 'orbit-works' }));

            const screenshot = await loadService();

            await startTimer(screenshot);
            fetchMonitoringSettings.mockClear();
            await screenshot.refreshScreenshotSettings();

            expect(fetchMonitoringSettings).toHaveBeenCalledWith('token-123', 'orbit-works');
        });

        it('skips the refresh while the timer is stopped', async () => {
            getTracking.mockReturnValue(trackingSession());

            const screenshot = await loadService();

            await screenshot.refreshScreenshotSettings();

            expect(fetchMonitoringSettings).not.toHaveBeenCalled();
        });
    });

    describe('durable queue recovery (US2)', () => {
        it("counts only the given member's queued screenshots (DTT-360)", async () => {
            const screenshot = await loadService();
            const db = await getDb();

            insertPendingScreenshot(db, queuedEntry());
            insertPendingScreenshot(db, queuedEntry({ id: 'shot-2', userId: 'member-2' }));

            expect(screenshot.countQueue('member-1')).toBe(1);
            expect(screenshot.countQueue('member-3')).toBe(0);
        });

        it('recovers a queue previously persisted to the db', async () => {
            const screenshot = await loadService();
            insertPendingScreenshot(await getDb(), queuedEntry());

            expect(screenshot.getQueue()).toEqual([queuedEntry()]);
        });

        it('survives a fresh module load — durable, not in-memory', async () => {
            await loadService();
            insertPendingScreenshot(await getDb(), queuedEntry());

            const second = await loadService();

            expect(second.getQueue()).toEqual([queuedEntry()]);
        });
    });

    describe('upload with retry (US3)', () => {
        beforeEach(() => {
            getTracking.mockReturnValue(trackingSession({ status: 'paused' }));
        });

        async function seedQueuedRow(overrides: Partial<QueuedScreenshot> = {}): Promise<void> {
            writeFileSync(join(SCREENSHOTS_DIR, 'shot-1.png'), Buffer.from([9]));
            insertPendingScreenshot(await getDb(), queuedEntry(overrides));
        }

        it('uploads a queued item and removes the file and entry on success', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            uploadQueuedScreenshot.mockResolvedValue({ ok: true });

            await screenshot.retryQueuedUploads();

            expect(uploadQueuedScreenshot).toHaveBeenCalledWith(
                'token-123',
                expect.objectContaining({ id: 'shot-1' }),
                Buffer.from([9])
            );
            expect(screenshot.getQueue()).toHaveLength(0);
            expect(existsSync(join(SCREENSHOTS_DIR, 'shot-1.png'))).toBe(false);
        });

        it('keeps a failed upload queued, increments its attempt count, and retries on the next call (DTT-103: retryable)', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            uploadQueuedScreenshot.mockResolvedValue({ ok: false, errorKind: 'retryable' });

            await screenshot.retryQueuedUploads();

            expect(screenshot.getQueue()).toEqual([
                expect.objectContaining({ id: 'shot-1', uploadAttempts: 1 })
            ]);
            expect(existsSync(join(SCREENSHOTS_DIR, 'shot-1.png'))).toBe(true);

            await screenshot.retryQueuedUploads();

            expect(uploadQueuedScreenshot).toHaveBeenCalledTimes(2);
            expect(screenshot.getQueue()).toEqual([
                expect.objectContaining({ id: 'shot-1', uploadAttempts: 2 })
            ]);
        });

        it('never resends a screenshot the backend accepted', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            uploadQueuedScreenshot.mockResolvedValue({ ok: true });

            await screenshot.retryQueuedUploads();
            await screenshot.retryQueuedUploads();

            expect(uploadQueuedScreenshot).toHaveBeenCalledTimes(1);
            expect(screenshot.getQueue()).toHaveLength(0);
        });

        it('keeps the entry and file when the capture is throttled, backing its session off without counting the attempt', async () => {
            const screenshot = await loadService();
            await seedQueuedRow({ uploadAttempts: 2 });
            uploadQueuedScreenshot.mockResolvedValue({ ok: false, errorKind: 'throttled' });

            await screenshot.retryQueuedUploads();

            expect(noteThrottled).toHaveBeenCalledWith('a1b2c3d4-1a2b-4c3d-9e0f-112233445566');
            expect(screenshot.getQueue()).toEqual([
                expect.objectContaining({ id: 'shot-1', uploadAttempts: 2 })
            ]);
            expect(existsSync(join(SCREENSHOTS_DIR, 'shot-1.png'))).toBe(true);
        });

        it('skips the screenshots of a session that is backed off, leaving them queued', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            isBackedOff.mockReturnValue(true);

            await screenshot.retryQueuedUploads();

            expect(uploadQueuedScreenshot).not.toHaveBeenCalled();
            expect(screenshot.getQueue()).toHaveLength(1);
        });

        it('holds a screenshot while activity of its window is still queued', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            hasPendingActivity.mockReturnValue(true);

            await screenshot.retryQueuedUploads();

            expect(hasPendingActivity).toHaveBeenCalledWith(
                'a1b2c3d4-1a2b-4c3d-9e0f-112233445566',
                '2026-09-04T13:00:00.000Z'
            );
            expect(uploadQueuedScreenshot).not.toHaveBeenCalled();
            expect(screenshot.getQueue()).toHaveLength(1);
        });

        it('clears the backoff of a session once one of its screenshots is accepted', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            uploadQueuedScreenshot.mockResolvedValue({ ok: true });

            await screenshot.retryQueuedUploads();

            expect(clearBackoff).toHaveBeenCalledWith('a1b2c3d4-1a2b-4c3d-9e0f-112233445566');
        });

        it('applies the monitoring settings of an accepted upload and still removes the entry', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            uploadQueuedScreenshot.mockResolvedValue({
                ok: true,
                settings: {
                    screenshotCapture: false,
                    screenshotIntervalMinutes: 7,
                    blurScreenshots: true,
                    idleReminderMinutes: 9
                }
            });

            await screenshot.retryQueuedUploads();

            expect(setIdleThresholdMinutes).toHaveBeenCalledWith(9);
            expect(screenshot.getQueue()).toHaveLength(0);
        });

        it('leaves the settings alone when an accepted upload carries none', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            uploadQueuedScreenshot.mockResolvedValue({ ok: true });

            await screenshot.retryQueuedUploads();

            expect(setIdleThresholdMinutes).not.toHaveBeenCalled();
            expect(screenshot.getQueue()).toHaveLength(0);
        });

        it('holds the screenshots of a session the backend has not accepted yet, leaving entry and file', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            isSessionSynced.mockReturnValue(false);

            await screenshot.retryQueuedUploads();

            expect(isSessionSynced).toHaveBeenCalledWith('a1b2c3d4-1a2b-4c3d-9e0f-112233445566');
            expect(uploadQueuedScreenshot).not.toHaveBeenCalled();
            expect(screenshot.getQueue()).toHaveLength(1);
            expect(existsSync(join(SCREENSHOTS_DIR, 'shot-1.png'))).toBe(true);
        });

        it('discards only the screenshots of the given session, files included', async () => {
            const screenshot = await loadService();
            const db = await getDb();

            for (const id of ['shot-1', 'shot-2', 'shot-3']) {
                writeFileSync(join(SCREENSHOTS_DIR, `${id}.png`), Buffer.from([9]));
            }

            insertPendingScreenshot(
                db,
                queuedEntry({
                    id: 'shot-1',
                    clientSessionId: 'session-a',
                    filePath: join(SCREENSHOTS_DIR, 'shot-1.png')
                })
            );
            insertPendingScreenshot(
                db,
                queuedEntry({
                    id: 'shot-2',
                    clientSessionId: 'session-b',
                    filePath: join(SCREENSHOTS_DIR, 'shot-2.png')
                })
            );
            insertPendingScreenshot(
                db,
                queuedEntry({
                    id: 'shot-3',
                    clientSessionId: 'session-a',
                    filePath: join(SCREENSHOTS_DIR, 'shot-3.png')
                })
            );

            screenshot.discardSessionEntries('session-a');

            expect(screenshot.getQueue().map((entry) => entry.id)).toEqual(['shot-2']);
            expect(existsSync(join(SCREENSHOTS_DIR, 'shot-1.png'))).toBe(false);
            expect(existsSync(join(SCREENSHOTS_DIR, 'shot-2.png'))).toBe(true);
            expect(existsSync(join(SCREENSHOTS_DIR, 'shot-3.png'))).toBe(false);
        });

        it('does not flag the sync indicator for a freshly queued item awaiting the next heartbeat (offline-first fix)', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();

            expect(screenshot.getQueue()).toEqual([
                expect.objectContaining({ id: 'shot-1', uploadAttempts: 0 })
            ]);
            expect((await loadMediaQueue()).getMediaQueueState()).toBe('idle');
        });

        it('flags the sync indicator only once an upload has actually failed', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            uploadQueuedScreenshot.mockResolvedValue({ ok: false, errorKind: 'retryable' });

            await screenshot.retryQueuedUploads();

            expect((await loadMediaQueue()).getMediaQueueState()).toBe('pending');
        });

        it('keeps retrying a retryable failure indefinitely, past any attempt count (DTT-103)', async () => {
            const screenshot = await loadService();
            await seedQueuedRow({ uploadAttempts: 9 });
            uploadQueuedScreenshot.mockResolvedValue({ ok: false, errorKind: 'retryable' });

            await screenshot.retryQueuedUploads();

            expect(screenshot.getQueue()).toEqual([
                expect.objectContaining({ id: 'shot-1', uploadAttempts: 10 })
            ]);
            expect(existsSync(join(SCREENSHOTS_DIR, 'shot-1.png'))).toBe(true);
        });

        it('discards an item immediately when the server rejects it as invalid (DTT-103)', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            uploadQueuedScreenshot.mockResolvedValue({ ok: false, errorKind: 'rejected' });

            await screenshot.retryQueuedUploads();

            expect(screenshot.getQueue()).toHaveLength(0);
            expect(existsSync(join(SCREENSHOTS_DIR, 'shot-1.png'))).toBe(false);
            expect((await loadMediaQueue()).getMediaQueueState()).not.toBe('paused');
        });

        it('stops the whole tick and leaves the item queued on an account-level error (DTT-103)', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            uploadQueuedScreenshot.mockResolvedValue({ ok: false, errorKind: 'account' });

            await screenshot.retryQueuedUploads();

            expect(screenshot.getQueue()).toEqual([
                expect.objectContaining({ id: 'shot-1', uploadAttempts: 0 })
            ]);
            expect((await loadMediaQueue()).getMediaQueueState()).toBe('paused');
        });

        it('retries independently of the capture timer, even while tracking is paused (DTT-103 regression)', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            uploadQueuedScreenshot.mockResolvedValue({ ok: false, errorKind: 'retryable' });
            getTracking.mockReturnValue(trackingSession({ status: 'paused' }));

            await startTimer(screenshot);
            screenshot.stopCaptureTimer();

            await screenshot.retryQueuedUploads();

            expect(uploadQueuedScreenshot).toHaveBeenCalledTimes(1);
        });

        it('does not attempt uploads when nobody is signed in', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            readSession.mockReturnValue(null);

            await screenshot.retryQueuedUploads();

            expect(uploadQueuedScreenshot).not.toHaveBeenCalled();
            expect(screenshot.getQueue()).toHaveLength(1);
        });

        it('refreshes capture-enabled and the interval from a successful upload response', async () => {
            const screenshot = await loadService();
            await seedQueuedRow();
            uploadQueuedScreenshot.mockResolvedValue({
                ok: true,
                settings: { screenshotCapture: false, screenshotIntervalMinutes: 7 }
            });

            await screenshot.retryQueuedUploads();

            expect(screenshot.getScreenshotIntervalMs()).toBe(7 * 60_000);
            expect(screenshot.isScreenshotCaptureEnabled()).toBe(false);
        });
    });

    describe('blur', () => {
        beforeEach(() => {
            getTracking.mockReturnValue(trackingSession());
            uploadQueuedScreenshot.mockResolvedValue({ ok: false });
        });

        it('blurs each capture before persisting when blurScreenshots is enabled (US1)', async () => {
            fetchMonitoringSettings.mockResolvedValue({
                screenshotCapture: true,
                screenshotIntervalMinutes: 1,
                blurScreenshots: true
            });

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(webContentsExecuteJavaScript).toHaveBeenCalledWith(
                expect.stringContaining(Buffer.from([1]).toString('base64'))
            );

            const queue = screenshot.getQueue();
            expect(queue).toHaveLength(1);
            expect(readFileSync(queue[0].filePath)).toEqual(Buffer.from('blurred'));
        });

        it('leaves the capture unmodified when blurScreenshots is disabled (US2)', async () => {
            fetchMonitoringSettings.mockResolvedValue({
                screenshotCapture: true,
                screenshotIntervalMinutes: 1,
                blurScreenshots: false
            });

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(webContentsExecuteJavaScript).not.toHaveBeenCalled();

            const queue = screenshot.getQueue();
            expect(queue).toHaveLength(1);
            expect(readFileSync(queue[0].filePath)).toEqual(Buffer.from([1]));
        });

        it('discards the capture and redoes the whole capture within the same tick when blur fails (US3)', async () => {
            fetchMonitoringSettings.mockResolvedValue({
                screenshotCapture: true,
                screenshotIntervalMinutes: 1,
                blurScreenshots: true
            });
            webContentsExecuteJavaScript.mockRejectedValueOnce(new Error('blur broke'));

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(captureAllDisplays).toHaveBeenCalledTimes(2);

            const queue = screenshot.getQueue();
            expect(queue).toHaveLength(1);
            expect(readFileSync(queue[0].filePath)).toEqual(Buffer.from('blurred'));
        });

        it('gives up after repeated blur failures and leaves nothing queued for that tick (US3)', async () => {
            fetchMonitoringSettings.mockResolvedValue({
                screenshotCapture: true,
                screenshotIntervalMinutes: 1,
                blurScreenshots: true
            });
            webContentsExecuteJavaScript.mockRejectedValue(new Error('blur broke'));

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(captureAllDisplays).toHaveBeenCalledTimes(3);
            expect(screenshot.getQueue()).toHaveLength(0);
            expect(readdirSync(SCREENSHOTS_DIR)).toHaveLength(0);
        });

        it('flips blur on for the next capture once a mid-session setting change arrives (US3)', async () => {
            fetchMonitoringSettings.mockResolvedValue({
                screenshotCapture: true,
                screenshotIntervalMinutes: 1,
                blurScreenshots: false
            });
            uploadQueuedScreenshot.mockResolvedValue({
                ok: true,
                settings: {
                    screenshotCapture: true,
                    screenshotIntervalMinutes: 1,
                    blurScreenshots: true
                }
            });

            const screenshot = await loadService();

            expect(screenshot.isBlurEnabled()).toBe(false);

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
            await screenshot.retryQueuedUploads();

            expect(screenshot.isBlurEnabled()).toBe(true);
        });
    });

    describe('capture warning', () => {
        beforeEach(() => {
            getTracking.mockReturnValue(trackingSession());
        });

        it('never lets a capture failure stop the recurring timer (US1 regression)', async () => {
            captureAllDisplays.mockRejectedValue(new Error('boom'));

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(captureAllDisplays).toHaveBeenCalledTimes(2);
        });

        it('emits a generic warning when capture fails (US1)', async () => {
            captureAllDisplays.mockRejectedValue(new Error('boom'));

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(emitScreenshotCaptureWarning).toHaveBeenCalledWith(fakeWindow, {});
        });

        it('treats an empty capture result as a failure too', async () => {
            captureAllDisplays.mockResolvedValue([]);

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(emitScreenshotCaptureWarning).toHaveBeenCalledWith(fakeWindow, {});
            expect(screenshot.getQueue()).toHaveLength(0);
        });

        it('clears the warning once capture succeeds again (US1)', async () => {
            captureAllDisplays.mockRejectedValueOnce(new Error('boom'));

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
            expect(emitScreenshotCaptureWarning).toHaveBeenCalledWith(fakeWindow, {});

            captureAllDisplays.mockResolvedValueOnce([fakeCapture(0, 1)]);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(emitScreenshotCaptureWarning).toHaveBeenLastCalledWith(fakeWindow, null);
        });

        it('does not re-emit while the failure persists across ticks (US2)', async () => {
            captureAllDisplays.mockRejectedValue(new Error('boom'));

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(emitScreenshotCaptureWarning).toHaveBeenCalledTimes(1);
        });

        it('treats a failure after a success as a new occurrence (US2/FR-008)', async () => {
            captureAllDisplays.mockRejectedValueOnce(new Error('boom'));

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            captureAllDisplays.mockResolvedValueOnce([fakeCapture(0, 1)]);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            captureAllDisplays.mockRejectedValueOnce(new Error('boom again'));
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(emitScreenshotCaptureWarning).toHaveBeenCalledTimes(3);
            expect(emitScreenshotCaptureWarning).toHaveBeenNthCalledWith(1, fakeWindow, {});
            expect(emitScreenshotCaptureWarning).toHaveBeenNthCalledWith(2, fakeWindow, null);
            expect(emitScreenshotCaptureWarning).toHaveBeenNthCalledWith(3, fakeWindow, {});
        });
    });
    describe('field shape', () => {
        it('persists nothing about the user beyond the fields the queue declares', async () => {
            getTracking.mockReturnValue(trackingSession());
            uploadQueuedScreenshot.mockResolvedValue({ ok: false });

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(Object.keys(screenshot.getQueue()[0]).sort()).toEqual([
                'capturedAt',
                'clientSessionId',
                'displayIndex',
                'filePath',
                'id',
                'organizationSlug',
                'taskId',
                'uploadAttempts',
                'userId'
            ]);
        });
    });
});
