import { app, type BrowserWindow } from 'electron';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
    MonitoringSettings,
    QueuedScreenshot,
    ScreenshotWarning
} from '../../../contracts/screenshots';
import { TRACKING_STATUS } from '../../../contracts/tracking';
import type { TrackingSession } from '../../types/models';
import { getTracking } from '../tracking';
import { readSession } from '../storage';
import { emitScreenshotCaptureWarning } from '../../ipc/tracking-events';
import { startActivitySampling, stopActivitySampling, takeIntervalActivity } from '../activity';
import { setIdleThresholdMinutes } from '../idle';
import { pauseAccountSync as pauseControlQueue } from '../sync/control-queue';
import {
    getMediaQueueState as computeMediaQueueState,
    isMediaQueuePaused,
    pauseAccountSync as pauseMediaQueue
} from '../sync/media-queue';
import { captureAllDisplays } from './capture';
import { fetchMonitoringSettings, uploadQueuedScreenshot } from './api';

const QUEUE_FILE_NAME = 'screenshots-queue.json';
const SCREENSHOTS_DIR_NAME = 'screenshots';
const DEFAULT_SCREENSHOT_INTERVAL_MINUTES = 10;
const BLUR_RADIUS = 20;
const MAX_CAPTURE_ATTEMPTS = 3;
const MAX_UPLOAD_ATTEMPTS = 10;

let intervalMs = DEFAULT_SCREENSHOT_INTERVAL_MINUTES * 60_000;
let captureEnabled = true;
let blurEnabled = false;
let queue: QueuedScreenshot[] = [];
let queueLoaded = false;
let timerRunning = false;
let captureTimer: ReturnType<typeof setTimeout> | null = null;
let getMainWindow: (() => BrowserWindow | null) | null = null;
let currentWarning: ScreenshotWarning | null = null;

export function setMainWindowProvider(provider: () => BrowserWindow | null): void {
    getMainWindow = provider;
}

function queuePath(): string {
    return join(app.getPath('userData'), QUEUE_FILE_NAME);
}

function screenshotsDir(): string {
    return join(app.getPath('userData'), SCREENSHOTS_DIR_NAME);
}

function screenshotPath(id: string): string {
    return join(screenshotsDir(), `${id}.png`);
}

export function getScreenshotIntervalMs(): number {
    return intervalMs;
}

export function isScreenshotCaptureEnabled(): boolean {
    return captureEnabled;
}

export function isBlurEnabled(): boolean {
    return blurEnabled;
}

function applyMonitoringSettings(settings: MonitoringSettings): void {
    captureEnabled = settings.screenshotCapture;
    blurEnabled = settings.blurScreenshots;

    if (
        Number.isFinite(settings.screenshotIntervalMinutes) &&
        settings.screenshotIntervalMinutes > 0
    ) {
        intervalMs = settings.screenshotIntervalMinutes * 60_000;
    }

    setIdleThresholdMinutes(settings.idleReminderMinutes);
}

function blurScript(base64Png: string): string {
    return `(async () => {
        const response = await fetch('data:image/png;base64,${base64Png}');
        const blob = await response.blob();
        const bitmap = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext('2d');
        ctx.filter = 'blur(${BLUR_RADIUS}px)';
        ctx.drawImage(bitmap, 0, 0);
        const outBlob = await canvas.convertToBlob({ type: 'image/png' });
        const reader = new FileReader();
        return await new Promise((resolve, reject) => {
            reader.onloadend = () => resolve(String(reader.result).split(',')[1]);
            reader.onerror = () => reject(new Error('failed to read blurred image'));
            reader.readAsDataURL(outBlob);
        });
    })()`;
}

async function blurImage(png: Buffer): Promise<Buffer> {
    const window = getMainWindow?.();

    if (!window || window.isDestroyed()) {
        throw new Error('no window available to perform blur');
    }

    const resultBase64: string = await window.webContents.executeJavaScript(
        blurScript(png.toString('base64'))
    );

    return Buffer.from(resultBase64, 'base64');
}

function reportCaptureFailure(): void {
    if (currentWarning !== null) return;

    currentWarning = {};
    emitScreenshotCaptureWarning(getMainWindow?.() ?? null, currentWarning);
}

function reportCaptureSuccess(): void {
    if (currentWarning === null) return;

    currentWarning = null;
    emitScreenshotCaptureWarning(getMainWindow?.() ?? null, null);
}

function isValidQueuedScreenshot(value: unknown): value is QueuedScreenshot {
    if (!value || typeof value !== 'object') return false;

    const candidate = value as Record<string, unknown>;

    return (
        typeof candidate.id === 'string' &&
        candidate.id.length > 0 &&
        typeof candidate.clientSessionId === 'string' &&
        candidate.clientSessionId.length > 0 &&
        typeof candidate.organizationSlug === 'string' &&
        typeof candidate.taskId === 'number' &&
        Number.isSafeInteger(candidate.taskId) &&
        candidate.taskId > 0 &&
        typeof candidate.memberId === 'string' &&
        candidate.memberId.length > 0 &&
        typeof candidate.capturedAt === 'string' &&
        candidate.capturedAt.length > 0 &&
        typeof candidate.displayIndex === 'number' &&
        Number.isSafeInteger(candidate.displayIndex) &&
        candidate.displayIndex >= 0 &&
        typeof candidate.filePath === 'string' &&
        candidate.filePath.length > 0 &&
        typeof candidate.uploadAttempts === 'number' &&
        Number.isSafeInteger(candidate.uploadAttempts) &&
        candidate.uploadAttempts >= 0 &&
        isValidActivityPercent(candidate.activityPercent)
    );
}

function isValidActivityPercent(value: unknown): boolean {
    if (value === undefined || value === null) return true;

    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 100;
}

function writeQueueIndex(): void {
    try {
        writeFileSync(queuePath(), JSON.stringify(queue), { mode: 0o600 });
    } catch (error) {
        console.error('[screenshot] failed to persist queue index', error);
    }
}

export function loadQueueIndex(): void {
    queueLoaded = true;

    const filePath = queuePath();

    if (!existsSync(filePath)) {
        queue = [];
        return;
    }

    try {
        const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'));

        queue = Array.isArray(parsed)
            ? parsed
                  .filter(isValidQueuedScreenshot)
                  .map((entry) => ({ ...entry, activityPercent: entry.activityPercent ?? null }))
            : [];
    } catch {
        queue = [];
    }
}

function ensureQueueLoaded(): void {
    if (!queueLoaded) loadQueueIndex();
}

export function getQueue(): readonly QueuedScreenshot[] {
    ensureQueueLoaded();
    return queue;
}

function removeQueueEntry(id: string): void {
    const entry = queue.find((item) => item.id === id);

    queue = queue.filter((item) => item.id !== id);
    writeQueueIndex();

    if (!entry) return;

    try {
        rmSync(entry.filePath, { force: true });
    } catch (error) {
        console.error('[screenshot] failed to remove uploaded file', entry.id, error);
    }
}

function persistCapture(
    meta: Pick<
        QueuedScreenshot,
        | 'clientSessionId'
        | 'organizationSlug'
        | 'taskId'
        | 'memberId'
        | 'capturedAt'
        | 'displayIndex'
        | 'activityPercent'
    >,
    png: Buffer
): void {
    try {
        const id = randomUUID();
        const filePath = screenshotPath(id);

        writeFileSync(filePath, png, { mode: 0o600 });

        queue.push({ ...meta, id, filePath, uploadAttempts: 0 });
    } catch (error) {
        console.error(
            '[screenshot] failed to persist capture for display',
            meta.displayIndex,
            error
        );
    }
}

async function captureForAllDisplays(
    session: TrackingSession,
    activityPercent: number | null,
    attempt = 1
): Promise<void> {
    ensureQueueLoaded();

    let captures: Array<{ displayIndex: number; png: Buffer }>;

    try {
        captures = await captureAllDisplays();
    } catch (error) {
        console.error('[screenshot] failed to enumerate displays', error);
        reportCaptureFailure();
        return;
    }

    if (captures.length === 0) {
        reportCaptureFailure();
        return;
    }

    reportCaptureSuccess();

    const capturedAt = new Date().toISOString();

    mkdirSync(screenshotsDir(), { recursive: true });

    const blurredCaptures: Array<{
        meta: Pick<
            QueuedScreenshot,
            | 'clientSessionId'
            | 'organizationSlug'
            | 'taskId'
            | 'memberId'
            | 'capturedAt'
            | 'displayIndex'
            | 'activityPercent'
        >;
        png: Buffer;
    }> = [];

    for (const { displayIndex, png } of captures) {
        const meta = {
            clientSessionId: session.clientSessionId,
            organizationSlug: session.organizationSlug,
            taskId: session.taskId,
            memberId: session.memberId,
            capturedAt,
            displayIndex,
            activityPercent
        };

        if (!blurEnabled) {
            blurredCaptures.push({ meta, png });
            continue;
        }

        try {
            blurredCaptures.push({ meta, png: await blurImage(png) });
        } catch (error) {
            console.error('[screenshot] blur failed, discarding capture', displayIndex, error);

            if (attempt < MAX_CAPTURE_ATTEMPTS) {
                return captureForAllDisplays(session, activityPercent, attempt + 1);
            }

            console.error('[screenshot] blur failed after max attempts, dropping this cycle');
            return;
        }
    }

    for (const { meta, png } of blurredCaptures) {
        persistCapture(meta, png);
    }

    writeQueueIndex();
}

export async function retryQueuedUploads(): Promise<void> {
    ensureQueueLoaded();

    const stored = readSession();

    if (isMediaQueuePaused() || !stored || queue.length === 0) return;

    for (const entry of [...queue]) {
        let imageBytes: Buffer;

        try {
            imageBytes = readFileSync(entry.filePath);
        } catch (error) {
            console.error('[screenshot] queued image missing, dropping entry', entry.id, error);
            removeQueueEntry(entry.id);
            continue;
        }

        const result = await uploadQueuedScreenshot(stored.token, entry, imageBytes);

        if (result.ok) {
            removeQueueEntry(entry.id);
            if (result.settings) applyMonitoringSettings(result.settings);
            continue;
        }

        if (result.errorKind === 'account') {
            console.error('[screenshot] account-level error, pausing sync', entry.id);
            pauseMediaQueue();
            pauseControlQueue();
            break;
        }

        if (result.errorKind === 'rejected') {
            console.error('[screenshot] discarding rejected item', entry.id);
            removeQueueEntry(entry.id);
            continue;
        }

        entry.uploadAttempts += 1;

        if (entry.uploadAttempts >= MAX_UPLOAD_ATTEMPTS) {
            console.error('[screenshot] discarding after max upload attempts', entry.id);
            removeQueueEntry(entry.id);
            continue;
        }

        writeQueueIndex();
    }
}

export function getMediaQueueState() {
    ensureQueueLoaded();
    return computeMediaQueueState(queue.length > 0);
}

async function captureTick(): Promise<void> {
    const session = getTracking();
    const activityPercent = takeIntervalActivity();

    if (captureEnabled && session && session.status === TRACKING_STATUS.RUNNING) {
        await captureForAllDisplays(session, activityPercent);
    }
}

function scheduleNextTick(): void {
    captureTimer = setTimeout(() => {
        void captureTick().finally(() => {
            if (timerRunning) scheduleNextTick();
        });
    }, getScreenshotIntervalMs());
}

async function bootstrapMonitoringSettings(): Promise<void> {
    const session = getTracking();
    const stored = readSession();

    if (!session || !stored) return;

    const settings = await fetchMonitoringSettings(stored.token, session.organizationSlug);

    if (settings) applyMonitoringSettings(settings);
}

export function startCaptureTimer(): void {
    stopCaptureTimer();
    timerRunning = true;
    startActivitySampling();

    void bootstrapMonitoringSettings().finally(() => {
        if (timerRunning) scheduleNextTick();
    });
}

export function stopCaptureTimer(): void {
    timerRunning = false;
    stopActivitySampling();

    if (captureTimer === null) return;

    clearTimeout(captureTimer);
    captureTimer = null;
}
