import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
import type { BrowserWindow } from 'electron';
import type {
    MonitoringSettings,
    QueuedScreenshot,
    ScreenshotWarning
} from '@/contracts/screenshots';
import { SYNC_FAILURE_KIND } from '@/contracts/sync';
import { TRACKING_STATUS } from '@/contracts/tracking';
import { emitScreenshotCaptureWarning } from '@/main/ipc/tracking-events';
import { hasPendingActivity, reportBeforeCapture } from '@/main/services/activity-report';
import { TrustedDate } from '@/main/services/clock';
import { getDb } from '@/main/services/db';
import { setIdleThresholdMinutes } from '@/main/services/idle';
import { intactRows, sealRow } from '@/main/services/integrity';
import { readSession } from '@/main/services/storage';
import { pauseAllSync } from '@/main/services/sync/account';
import { clearBackoff, isBackedOff, noteThrottled } from '@/main/services/sync/backoff';
import { isMediaQueuePaused, setMediaQueuePendingProvider } from '@/main/services/sync/media-queue';
import { getTracking, isSessionSynced } from '@/main/services/tracking';
import type { TrackingSession } from '@/main/types/models';
import { fetchMonitoringSettings, uploadQueuedScreenshot } from './api';
import { captureAllDisplays } from './capture';

const SCREENSHOTS_DIR_NAME = 'screenshots';
const DEFAULT_SCREENSHOT_INTERVAL_MINUTES = 10;
const BLUR_RADIUS = 20;
const MAX_CAPTURE_ATTEMPTS = 3;

interface PendingScreenshotRow {
    id: string;
    client_session_id: string;
    organization_slug: string;
    task_id: number;
    user_id: string;
    captured_at: string;
    display_index: number;
    file_path: string;
    upload_attempts: number;
    integrity: string | null;
}

let intervalMs = DEFAULT_SCREENSHOT_INTERVAL_MINUTES * 60_000;
let captureEnabled = true;
let blurEnabled = false;
let timerRunning = false;
let captureTimer: ReturnType<typeof setTimeout> | null = null;
let getMainWindow: (() => BrowserWindow | null) | null = null;
let currentWarning: ScreenshotWarning | null = null;

export function setMainWindowProvider(provider: () => BrowserWindow | null): void {
    getMainWindow = provider;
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
    if (currentWarning !== null) {
        return;
    }

    currentWarning = {};
    emitScreenshotCaptureWarning(getMainWindow?.() ?? null, currentWarning);
}

function reportCaptureSuccess(): void {
    if (currentWarning === null) {
        return;
    }

    currentWarning = null;
    emitScreenshotCaptureWarning(getMainWindow?.() ?? null, null);
}

function rowToEntry(row: PendingScreenshotRow): QueuedScreenshot {
    return {
        id: row.id,
        clientSessionId: row.client_session_id,
        organizationSlug: row.organization_slug,
        taskId: row.task_id,
        userId: row.user_id,
        capturedAt: row.captured_at,
        displayIndex: row.display_index,
        filePath: row.file_path,
        uploadAttempts: row.upload_attempts
    };
}

export function getQueue(): readonly QueuedScreenshot[] {
    const rows = getDb()
        .prepare('SELECT * FROM screenshots ORDER BY rowid ASC')
        .all() as unknown as PendingScreenshotRow[];

    return intactRows('screenshots', rows, (row) => removeCaptureFile(row.id, row.file_path)).map(
        rowToEntry
    );
}

export function countQueue(userId: string): number {
    return getQueue().filter((entry) => entry.userId === userId).length;
}

setMediaQueuePendingProvider(() => getQueue().some((entry) => entry.uploadAttempts > 0));

function removeCaptureFile(id: string, filePath: string): void {
    try {
        rmSync(filePath, { force: true });
    } catch (error) {
        console.error('[screenshot] failed to remove uploaded file', id, error);
    }
}

function removeQueueEntry(id: string): void {
    const db = getDb();
    const row = db.prepare('SELECT file_path FROM screenshots WHERE id = ?').get(id) as
        Pick<PendingScreenshotRow, 'file_path'> | undefined;

    db.prepare('DELETE FROM screenshots WHERE id = ?').run(id);

    if (!row) {
        return;
    }

    removeCaptureFile(id, row.file_path);
}

export function discardSessionEntries(clientSessionId: string): void {
    const rows = getDb()
        .prepare('SELECT id FROM screenshots WHERE client_session_id = ?')
        .all(clientSessionId) as { id: string }[];

    for (const row of rows) {
        removeQueueEntry(row.id);
    }
}

export function discardQueue(): void {
    const rows = getDb().prepare('SELECT id FROM screenshots').all() as { id: string }[];

    for (const row of rows) {
        removeQueueEntry(row.id);
    }
}

function persistCapture(
    meta: Pick<
        QueuedScreenshot,
        'clientSessionId' | 'organizationSlug' | 'taskId' | 'userId' | 'capturedAt' | 'displayIndex'
    >,
    png: Buffer
): void {
    try {
        const id = randomUUID();
        const filePath = screenshotPath(id);

        writeFileSync(filePath, png, { mode: 0o600 });

        const integrity = sealRow('screenshots', {
            id,
            client_session_id: meta.clientSessionId,
            organization_slug: meta.organizationSlug,
            task_id: meta.taskId,
            user_id: meta.userId,
            captured_at: meta.capturedAt,
            display_index: meta.displayIndex,
            file_path: filePath
        });

        getDb()
            .prepare(
                `INSERT INTO screenshots (
                    id, client_session_id, organization_slug, task_id, user_id,
                    captured_at, display_index, file_path, upload_attempts, integrity
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
            )
            .run(
                id,
                meta.clientSessionId,
                meta.organizationSlug,
                meta.taskId,
                meta.userId,
                meta.capturedAt,
                meta.displayIndex,
                filePath,
                integrity
            );
    } catch (error) {
        console.error(
            '[screenshot] failed to persist capture for display',
            meta.displayIndex,
            error
        );
    }
}

async function captureForAllDisplays(session: TrackingSession, attempt = 1): Promise<void> {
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

    const capturedAt = new TrustedDate().toISOString();

    mkdirSync(screenshotsDir(), { recursive: true });

    const blurredCaptures: Array<{
        meta: Pick<
            QueuedScreenshot,
            | 'clientSessionId'
            | 'organizationSlug'
            | 'taskId'
            | 'userId'
            | 'capturedAt'
            | 'displayIndex'
        >;
        png: Buffer;
    }> = [];

    for (const { displayIndex, png } of captures) {
        const meta = {
            clientSessionId: session.clientSessionId,
            organizationSlug: session.organizationSlug,
            taskId: session.taskId,
            userId: session.userId,
            capturedAt,
            displayIndex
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
                return captureForAllDisplays(session, attempt + 1);
            }

            console.error('[screenshot] blur failed after max attempts, dropping this cycle');

            return;
        }
    }

    for (const { meta, png } of blurredCaptures) {
        persistCapture(meta, png);
    }
}

function incrementUploadAttempts(id: string, uploadAttempts: number): void {
    getDb()
        .prepare('UPDATE screenshots SET upload_attempts = ? WHERE id = ?')
        .run(uploadAttempts, id);
}

export async function retryQueuedUploads(): Promise<void> {
    const stored = readSession();
    const queue = getQueue();

    if (isMediaQueuePaused() || !stored || queue.length === 0) {
        return;
    }

    for (const entry of queue) {
        if (
            !isSessionSynced(entry.clientSessionId) ||
            isBackedOff(entry.clientSessionId) ||
            hasPendingActivity(entry.clientSessionId, entry.capturedAt)
        ) {
            continue;
        }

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
            clearBackoff(entry.clientSessionId);

            if (result.settings) {
                applyMonitoringSettings(result.settings);
            }

            continue;
        }

        if (result.errorKind === SYNC_FAILURE_KIND.ACCOUNT) {
            console.error('[screenshot] account-level error, pausing sync', entry.id);
            pauseAllSync();
            break;
        }

        if (result.errorKind === SYNC_FAILURE_KIND.REJECTED) {
            console.error('[screenshot] discarding rejected item', entry.id);
            removeQueueEntry(entry.id);
            continue;
        }

        if (result.errorKind === SYNC_FAILURE_KIND.THROTTLED) {
            noteThrottled(entry.clientSessionId);
            continue;
        }

        const uploadAttempts = entry.uploadAttempts + 1;

        console.error(
            '[screenshot] upload failed, will retry',
            entry.id,
            'attempt',
            uploadAttempts,
            'errorKind:',
            result.errorKind
        );

        incrementUploadAttempts(entry.id, uploadAttempts);
    }
}

async function captureTick(): Promise<void> {
    const session = getTracking();

    if (captureEnabled && session && session.status === TRACKING_STATUS.RUNNING) {
        // The server sums only the activity that reaches it before this screenshot.
        reportBeforeCapture(session);
        await captureForAllDisplays(session);
    }
}

function scheduleNextTick(): void {
    captureTimer = setTimeout(() => {
        void captureTick().finally(() => {
            if (timerRunning) {
                scheduleNextTick();
            }
        });
    }, getScreenshotIntervalMs());
}

export async function refreshScreenshotSettings(): Promise<void> {
    const session = getTracking();
    const stored = readSession();

    if (!timerRunning || !session || !stored) {
        return;
    }

    const settings = await fetchMonitoringSettings(stored.token, session.organizationSlug);

    if (settings) {
        applyMonitoringSettings(settings);
    }
}

export function startCaptureTimer(): void {
    stopCaptureTimer();
    timerRunning = true;

    void refreshScreenshotSettings().finally(() => {
        if (timerRunning) {
            scheduleNextTick();
        }
    });
}

export function stopCaptureTimer(): void {
    timerRunning = false;

    if (captureTimer === null) {
        return;
    }

    clearTimeout(captureTimer);
    captureTimer = null;
}
