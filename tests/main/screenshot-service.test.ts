import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { QueuedScreenshot } from '../../src/contracts/screenshots';

const USER_DATA_DIR = '/tmp/dtt-app-test';
const QUEUE_PATH = join(USER_DATA_DIR, 'screenshots-queue.json');
const SCREENSHOTS_DIR = join(USER_DATA_DIR, 'screenshots');
const DEFAULT_INTERVAL_MS = 60_000;
const FALLBACK_INTERVAL_MS = 10 * 60_000;

const captureAllDisplays = vi.fn();
const getSession = vi.fn();
const readSession = vi.fn();
const fetchMonitoringSettings = vi.fn();
const uploadQueuedScreenshot = vi.fn();
const webContentsExecuteJavaScript = vi.fn();
const emitScreenshotCaptureWarning = vi.fn();
const startActivitySampling = vi.fn();
const stopActivitySampling = vi.fn();
const takeIntervalActivity = vi.fn();
const setIdleThresholdMinutes = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(USER_DATA_DIR) }
}));

const fakeWindow = {
    isDestroyed: () => false,
    webContents: {
        executeJavaScript: (...args: unknown[]) => webContentsExecuteJavaScript(...args)
    }
};

vi.mock('../../src/main/services/tracking', () => ({
    getSession: (...args: unknown[]) => getSession(...args)
}));

vi.mock('../../src/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args)
}));

vi.mock('../../src/main/services/activity', () => ({
    startActivitySampling: () => startActivitySampling(),
    stopActivitySampling: () => stopActivitySampling(),
    takeIntervalActivity: () => takeIntervalActivity()
}));

vi.mock('../../src/main/services/idle', () => ({
    setIdleThresholdMinutes: (...args: unknown[]) => setIdleThresholdMinutes(...args)
}));

vi.mock('../../src/main/services/screenshot/capture', () => ({
    captureAllDisplays: (...args: unknown[]) => captureAllDisplays(...args)
}));

vi.mock('../../src/main/services/screenshot/api', () => ({
    fetchMonitoringSettings: (...args: unknown[]) => fetchMonitoringSettings(...args),
    uploadQueuedScreenshot: (...args: unknown[]) => uploadQueuedScreenshot(...args)
}));

vi.mock('../../src/main/ipc/session-events', () => ({
    emitScreenshotCaptureWarning: (...args: unknown[]) => emitScreenshotCaptureWarning(...args)
}));

async function loadService() {
    vi.resetModules();
    const service = await import('../../src/main/services/screenshot');
    service.setMainWindowProvider(() => fakeWindow as never);
    return service;
}

function fakeCapture(displayIndex: number, byte: number) {
    return { displayIndex, png: Buffer.from([byte]) };
}

function trackingSession(overrides: Record<string, unknown> = {}) {
    return {
        clientSessionId: 'a1b2c3d4-1a2b-4c3d-9e0f-112233445566',
        memberId: 'member-1',
        organizationSlug: 'atlas-labs',
        taskId: 501,
        taskTitle: 'Offline sync',
        projectName: 'Mobile App',
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        accumulatedMs: 0,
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
        memberId: 'member-1',
        capturedAt: '2026-09-04T13:00:00.000Z',
        displayIndex: 0,
        filePath: join(SCREENSHOTS_DIR, 'shot-1.png'),
        uploadAttempts: 0,
        activityPercent: null,
        ...overrides
    };
}

function clearDir(dir: string) {
    if (!existsSync(dir)) return;
    for (const file of readdirSync(dir)) rmSync(join(dir, file), { force: true });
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
        getSession.mockReset();
        readSession.mockReset();
        fetchMonitoringSettings.mockReset();
        uploadQueuedScreenshot.mockReset();
        webContentsExecuteJavaScript.mockReset();
        emitScreenshotCaptureWarning.mockReset();
        startActivitySampling.mockReset();
        stopActivitySampling.mockReset();
        takeIntervalActivity.mockReset();
        takeIntervalActivity.mockReturnValue(null);
        setIdleThresholdMinutes.mockReset();

        captureAllDisplays.mockResolvedValue([fakeCapture(0, 1)]);
        getSession.mockReturnValue(null);
        readSession.mockReturnValue({ token: 'token-123', memberId: 'member-1' });
        fetchMonitoringSettings.mockResolvedValue({
            screenshotCapture: true,
            screenshotIntervalMinutes: 1,
            blurScreenshots: false,
            idleReminderMinutes: 5
        });
        uploadQueuedScreenshot.mockResolvedValue({ ok: true });
        webContentsExecuteJavaScript.mockResolvedValue(Buffer.from('blurred').toString('base64'));

        mkdirSync(SCREENSHOTS_DIR, { recursive: true });
        rmSync(QUEUE_PATH, { force: true });
        clearDir(SCREENSHOTS_DIR);
    });

    afterEach(() => {
        vi.useRealTimers();
        rmSync(QUEUE_PATH, { force: true });
        clearDir(SCREENSHOTS_DIR);
    });

    describe('idle threshold (DTT-101)', () => {
        it('hands the organization idle reminder to the watcher when a session starts', async () => {
            getSession.mockReturnValue(trackingSession());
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
            getSession.mockReturnValue(trackingSession());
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

            expect(setIdleThresholdMinutes).toHaveBeenCalledWith(15);
        });

        it('leaves the threshold in force when the settings cannot be read', async () => {
            getSession.mockReturnValue(trackingSession());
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
            getSession.mockReturnValue(trackingSession({ status: 'paused' }));

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(captureAllDisplays).not.toHaveBeenCalled();
            expect(screenshot.getQueue()).toHaveLength(0);
        });

        it('captures nothing when the org has disabled screenshot capture', async () => {
            getSession.mockReturnValue(trackingSession());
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
            getSession.mockReturnValue(trackingSession());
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
                memberId: 'member-1',
                capturedAt: '2026-09-04T13:01:00.000Z',
                displayIndex: 0
            });
            expect(queue[1]).toMatchObject({ displayIndex: 1 });
            expect(existsSync(queue[0].filePath)).toBe(true);
            expect(existsSync(queue[1].filePath)).toBe(true);
        });

        it('stops capturing immediately once the timer is stopped (pause)', async () => {
            getSession.mockReturnValue(trackingSession());
            uploadQueuedScreenshot.mockResolvedValue({ ok: false });

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
            expect(screenshot.getQueue()).toHaveLength(1);

            screenshot.stopCaptureTimer();
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS * 5);

            expect(screenshot.getQueue()).toHaveLength(1);
        });
    });

    describe('durable queue recovery (US2)', () => {
        it('recovers a queue previously persisted to disk', async () => {
            writeFileSync(QUEUE_PATH, JSON.stringify([queuedEntry()]));

            const screenshot = await loadService();
            screenshot.loadQueueIndex();

            expect(screenshot.getQueue()).toEqual([queuedEntry()]);
        });

        it('lazily loads the persisted queue on first read, without an explicit call', async () => {
            writeFileSync(QUEUE_PATH, JSON.stringify([queuedEntry()]));

            const screenshot = await loadService();

            expect(screenshot.getQueue()).toEqual([queuedEntry()]);
        });

        it('drops malformed entries without throwing', async () => {
            writeFileSync(
                QUEUE_PATH,
                JSON.stringify([queuedEntry(), { bogus: true }, { ...queuedEntry(), taskId: -1 }])
            );

            const screenshot = await loadService();
            screenshot.loadQueueIndex();

            expect(screenshot.getQueue()).toEqual([queuedEntry()]);
        });

        it('treats a non-array index as empty rather than throwing', async () => {
            writeFileSync(QUEUE_PATH, JSON.stringify({ not: 'an array' }));

            const screenshot = await loadService();
            screenshot.loadQueueIndex();

            expect(screenshot.getQueue()).toEqual([]);
        });

        it('treats a corrupted file as empty rather than throwing', async () => {
            writeFileSync(QUEUE_PATH, 'not json{');

            const screenshot = await loadService();

            expect(() => screenshot.loadQueueIndex()).not.toThrow();
            expect(screenshot.getQueue()).toEqual([]);
        });
    });

    describe('upload with retry (US3)', () => {
        beforeEach(() => {
            getSession.mockReturnValue(trackingSession({ status: 'paused' }));
        });

        function seedQueuedFile(): void {
            writeFileSync(join(SCREENSHOTS_DIR, 'shot-1.png'), Buffer.from([9]));
            writeFileSync(QUEUE_PATH, JSON.stringify([queuedEntry()]));
        }

        it('uploads a queued item and removes the file and entry on success', async () => {
            seedQueuedFile();
            uploadQueuedScreenshot.mockResolvedValue({ ok: true });

            const screenshot = await loadService();
            screenshot.loadQueueIndex();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(uploadQueuedScreenshot).toHaveBeenCalledWith(
                'token-123',
                expect.objectContaining({ id: 'shot-1' }),
                Buffer.from([9])
            );
            expect(screenshot.getQueue()).toHaveLength(0);
            expect(existsSync(join(SCREENSHOTS_DIR, 'shot-1.png'))).toBe(false);
        });

        it('keeps a failed upload queued, increments its attempt count, and retries on the next tick', async () => {
            seedQueuedFile();
            uploadQueuedScreenshot.mockResolvedValue({ ok: false });

            const screenshot = await loadService();
            screenshot.loadQueueIndex();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(screenshot.getQueue()).toEqual([
                expect.objectContaining({ id: 'shot-1', uploadAttempts: 1 })
            ]);
            expect(existsSync(join(SCREENSHOTS_DIR, 'shot-1.png'))).toBe(true);

            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(uploadQueuedScreenshot).toHaveBeenCalledTimes(2);
            expect(screenshot.getQueue()).toEqual([
                expect.objectContaining({ id: 'shot-1', uploadAttempts: 2 })
            ]);
        });

        it('does not attempt uploads when nobody is signed in', async () => {
            seedQueuedFile();
            readSession.mockReturnValue(null);

            const screenshot = await loadService();
            screenshot.loadQueueIndex();

            // No stored session means bootstrap can't fetch settings either, so the
            // timer falls back to the default interval instead of the mocked one.
            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(FALLBACK_INTERVAL_MS);

            expect(uploadQueuedScreenshot).not.toHaveBeenCalled();
            expect(screenshot.getQueue()).toHaveLength(1);
        });

        it('refreshes capture-enabled and the interval from a successful upload response', async () => {
            seedQueuedFile();
            uploadQueuedScreenshot.mockResolvedValue({
                ok: true,
                settings: { screenshotCapture: false, screenshotIntervalMinutes: 7 }
            });

            const screenshot = await loadService();
            screenshot.loadQueueIndex();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(screenshot.getScreenshotIntervalMs()).toBe(7 * 60_000);
            expect(screenshot.isScreenshotCaptureEnabled()).toBe(false);
        });
    });

    describe('blur', () => {
        beforeEach(() => {
            getSession.mockReturnValue(trackingSession());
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

        it('holds a capture in memory (never written or queued) when blur fails, and retries it on the next tick (US3)', async () => {
            fetchMonitoringSettings.mockResolvedValue({
                screenshotCapture: true,
                screenshotIntervalMinutes: 1,
                blurScreenshots: true
            });
            webContentsExecuteJavaScript.mockRejectedValueOnce(new Error('blur broke'));

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(screenshot.getQueue()).toHaveLength(0);
            expect(readdirSync(SCREENSHOTS_DIR)).toHaveLength(0);
            expect(captureAllDisplays).toHaveBeenCalledTimes(1);

            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(screenshot.getQueue().length).toBeGreaterThanOrEqual(1);
        });

        it('preserves the original capturedAt when a held capture is later blurred successfully on retry (US3)', async () => {
            fetchMonitoringSettings.mockResolvedValue({
                screenshotCapture: true,
                screenshotIntervalMinutes: 1,
                blurScreenshots: true
            });
            webContentsExecuteJavaScript.mockRejectedValueOnce(new Error('blur broke'));

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
            expect(screenshot.getQueue()).toHaveLength(0);

            captureAllDisplays.mockResolvedValue([]);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            const queue = screenshot.getQueue();
            expect(queue).toHaveLength(1);
            expect(queue[0].capturedAt).toBe('2026-09-04T13:01:00.000Z');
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

            expect(screenshot.isBlurEnabled()).toBe(true);
        });
    });

    describe('capture warning', () => {
        beforeEach(() => {
            getSession.mockReturnValue(trackingSession());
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
    describe('activity percentage (DTT-100)', () => {
        it('stamps the interval activity on every display it captured', async () => {
            captureAllDisplays.mockResolvedValue([fakeCapture(0, 1), fakeCapture(1, 2)]);
            getSession.mockReturnValue(trackingSession());
            uploadQueuedScreenshot.mockResolvedValue({ ok: false });
            takeIntervalActivity.mockReturnValue(73);

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            const queue = screenshot.getQueue();

            expect(queue).toHaveLength(2);
            expect(queue[0].activityPercent).toBe(73);
            expect(queue[1].activityPercent).toBe(73);
        });

        it('reads the interval activity once per tick, not once per display', async () => {
            captureAllDisplays.mockResolvedValue([fakeCapture(0, 1), fakeCapture(1, 2)]);
            getSession.mockReturnValue(trackingSession());
            uploadQueuedScreenshot.mockResolvedValue({ ok: false });
            takeIntervalActivity.mockReturnValue(50);

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(takeIntervalActivity).toHaveBeenCalledTimes(1);
        });

        it('keeps an interval measured as idle apart from one never measured', async () => {
            getSession.mockReturnValue(trackingSession());
            uploadQueuedScreenshot.mockResolvedValue({ ok: false });
            takeIntervalActivity.mockReturnValueOnce(0).mockReturnValueOnce(null);

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            const queue = screenshot.getQueue();

            expect(queue[0].activityPercent).toBe(0);
            expect(queue[1].activityPercent).toBeNull();
        });

        it('consumes the interval activity even on a tick that captures nothing', async () => {
            getSession.mockReturnValue(trackingSession({ status: 'paused' }));

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(captureAllDisplays).not.toHaveBeenCalled();
            expect(takeIntervalActivity).toHaveBeenCalledTimes(1);
        });

        it('samples activity for as long as the capture timer runs', async () => {
            const screenshot = await loadService();

            await startTimer(screenshot);
            expect(startActivitySampling).toHaveBeenCalledTimes(1);

            screenshot.stopCaptureTimer();
            expect(stopActivitySampling).toHaveBeenCalled();
        });

        it('gives a capture held for blur the activity of the interval it was captured in', async () => {
            getSession.mockReturnValue(trackingSession());
            fetchMonitoringSettings.mockResolvedValue({
                screenshotCapture: true,
                screenshotIntervalMinutes: 1,
                blurScreenshots: true
            });
            uploadQueuedScreenshot.mockResolvedValue({ ok: false });
            webContentsExecuteJavaScript.mockRejectedValueOnce(new Error('no window'));
            takeIntervalActivity.mockReturnValueOnce(64).mockReturnValueOnce(12);

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(screenshot.getQueue()).toHaveLength(0);

            webContentsExecuteJavaScript.mockResolvedValue(Buffer.from([9]).toString('base64'));
            captureAllDisplays.mockResolvedValue([]);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            const queue = screenshot.getQueue();

            expect(queue).toHaveLength(1);
            expect(queue[0].activityPercent).toBe(64);
        });

        it('reads a queue entry written before this feature as not measured', async () => {
            const { activityPercent: _ignored, ...legacy } = queuedEntry();

            writeFileSync(QUEUE_PATH, JSON.stringify([legacy]));

            const screenshot = await loadService();
            screenshot.loadQueueIndex();

            expect(screenshot.getQueue()).toEqual([queuedEntry()]);
        });

        it('drops an entry whose activity percentage is out of range or malformed', async () => {
            writeFileSync(
                QUEUE_PATH,
                JSON.stringify([
                    queuedEntry(),
                    { ...queuedEntry(), id: 'shot-2', activityPercent: 101 },
                    { ...queuedEntry(), id: 'shot-3', activityPercent: -1 },
                    { ...queuedEntry(), id: 'shot-4', activityPercent: 40.5 },
                    { ...queuedEntry(), id: 'shot-5', activityPercent: '40' }
                ])
            );

            const screenshot = await loadService();
            screenshot.loadQueueIndex();

            expect(screenshot.getQueue()).toEqual([queuedEntry()]);
        });

        it('persists nothing about the member beyond the fields the queue declares', async () => {
            getSession.mockReturnValue(trackingSession());
            uploadQueuedScreenshot.mockResolvedValue({ ok: false });
            takeIntervalActivity.mockReturnValue(30);

            const screenshot = await loadService();

            await startTimer(screenshot);
            await vi.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);

            expect(Object.keys(screenshot.getQueue()[0]).sort()).toEqual([
                'activityPercent',
                'capturedAt',
                'clientSessionId',
                'displayIndex',
                'filePath',
                'id',
                'memberId',
                'organizationSlug',
                'taskId',
                'uploadAttempts'
            ]);
        });
    });
});
