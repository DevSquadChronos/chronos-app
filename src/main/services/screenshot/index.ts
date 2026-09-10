import { app } from 'electron';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { QueuedScreenshot } from '../../../contracts/screenshots';
import { TRACKING_STATUS } from '../../../contracts/tracking';
import type { TrackingSession } from '../../types/models';
import { getSession } from '../tracking';
import { readSession } from '../storage';
import { captureAllDisplays } from './capture';
import { fetchMonitoringSettings, uploadQueuedScreenshot, type MonitoringSettings } from './api';

const QUEUE_FILE_NAME = 'screenshots-queue.json';
const SCREENSHOTS_DIR_NAME = 'screenshots';
const DEFAULT_SCREENSHOT_INTERVAL_MINUTES = 10;

let intervalMs = DEFAULT_SCREENSHOT_INTERVAL_MINUTES * 60_000;
let captureEnabled = true;
let queue: QueuedScreenshot[] = [];
let queueLoaded = false;
let timerRunning = false;
let captureTimer: ReturnType<typeof setTimeout> | null = null;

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

function applyMonitoringSettings(settings: MonitoringSettings): void {
    captureEnabled = settings.screenshotCapture;

    if (
        Number.isFinite(settings.screenshotIntervalMinutes) &&
        settings.screenshotIntervalMinutes > 0
    ) {
        intervalMs = settings.screenshotIntervalMinutes * 60_000;
    }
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
        candidate.uploadAttempts >= 0
    );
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

        queue = Array.isArray(parsed) ? parsed.filter(isValidQueuedScreenshot) : [];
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

async function captureForAllDisplays(session: TrackingSession): Promise<void> {
    ensureQueueLoaded();

    let captures: Array<{ displayIndex: number; png: Buffer }>;

    try {
        captures = await captureAllDisplays();
    } catch (error) {
        console.error('[screenshot] failed to enumerate displays', error);
        return;
    }

    const capturedAt = new Date().toISOString();

    mkdirSync(screenshotsDir(), { recursive: true });

    captures.forEach(({ displayIndex, png }) => {
        try {
            const id = randomUUID();
            const filePath = screenshotPath(id);

            writeFileSync(filePath, png, { mode: 0o600 });

            queue.push({
                id,
                clientSessionId: session.clientSessionId,
                organizationSlug: session.organizationSlug,
                taskId: session.taskId,
                memberId: session.memberId,
                capturedAt,
                displayIndex,
                filePath,
                uploadAttempts: 0
            });
        } catch (error) {
            console.error(
                '[screenshot] failed to persist capture for display',
                displayIndex,
                error
            );
        }
    });

    writeQueueIndex();
}

async function retryQueuedUploads(): Promise<void> {
    ensureQueueLoaded();

    const stored = readSession();

    if (!stored || queue.length === 0) return;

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

        entry.uploadAttempts += 1;
        writeQueueIndex();
    }
}

async function captureTick(): Promise<void> {
    const session = getSession();

    if (captureEnabled && session && session.status === TRACKING_STATUS.RUNNING) {
        await captureForAllDisplays(session);
    }

    await retryQueuedUploads();
}

function scheduleNextTick(): void {
    captureTimer = setTimeout(() => {
        void captureTick().finally(() => {
            if (timerRunning) scheduleNextTick();
        });
    }, getScreenshotIntervalMs());
}

async function bootstrapMonitoringSettings(): Promise<void> {
    const session = getSession();
    const stored = readSession();

    if (!session || !stored) return;

    const settings = await fetchMonitoringSettings(stored.token, session.organizationSlug);

    if (settings) applyMonitoringSettings(settings);
}

export function startCaptureTimer(): void {
    stopCaptureTimer();
    timerRunning = true;

    void bootstrapMonitoringSettings().finally(() => {
        if (timerRunning) scheduleNextTick();
    });
}

export function stopCaptureTimer(): void {
    timerRunning = false;

    if (captureTimer === null) return;

    clearTimeout(captureTimer);
    captureTimer = null;
}
