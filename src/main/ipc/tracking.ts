import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import {
    abandonTracking,
    discardCurrentSession,
    getSnapshot,
    getTracking,
    pauseTracking,
    resumeTracking,
    setSyncState,
    setTimeEntryId,
    startTracking,
    switchTracking,
    toSnapshot
} from '@/main/services/tracking';
import { upsertTrackingSession } from '@/main/services/tracking/api';
import { clearSession, readSession } from '@/main/services/storage';
import { recordTaskTracked } from '@/main/services/recent-tracked-tasks';
import { startCaptureTimer, stopCaptureTimer } from '@/main/services/screenshot';
import {
    reportNowFor,
    startActivityReportTimer,
    stopActivityReportTimer
} from '@/main/services/activity-report';
import { startIdleWatch, stopIdleWatch, takePendingIdleInstant } from '@/main/services/idle';
import { setRetryHandler } from '@/main/services/sync/control-queue';
import { pauseAllSync } from '@/main/services/sync/account';
import { notifySyncStateChanged } from '@/main/services/sync/events';
import { emitSessionInvalidated } from './auth-events';
import { emitTrackingStateChanged } from './tracking-events';
import type { Outcome } from '@/main/types/global';
import type { Instant, TrackingSession } from '@/main/types/models';
import {
    TRACKING_ERROR_CODE,
    TRACKING_STATUS,
    TRACKING_SYNC_STATE,
    type StartTrackingInput,
    type TrackingError,
    type TrackingResult,
    type TrackingSyncState
} from '@/contracts/tracking';

const displayTextSchema = z.string().min(1).max(255);

const startTrackingPayloadSchema = z.object({
    organizationSlug: z
        .string()
        .min(1)
        .max(64)
        .regex(/^[a-z0-9][a-z0-9-]*$/),
    taskId: z.number().int().positive(),
    taskTitle: displayTextSchema,
    projectName: displayTextSchema
}) satisfies z.ZodType<StartTrackingInput, unknown>;

type Transition = () => Outcome<TrackingSession, TrackingError>;

let windowProvider: (() => BrowserWindow | null) | null = null;

function currentWindow(): BrowserWindow | null {
    return windowProvider?.() ?? null;
}

function applySyncState(
    clientSessionId: string,
    syncState: TrackingSyncState,
    getWindow: () => BrowserWindow | null
): void {
    const updated = setSyncState(clientSessionId, syncState);

    notifySyncStateChanged();

    if (updated) emitTrackingStateChanged(getWindow(), toSnapshot(updated));
}

async function syncTracking(
    tracking: TrackingSession,
    token: string,
    getWindow: () => BrowserWindow | null,
    failureTarget: string = tracking.clientSessionId
): Promise<TrackingSyncState | null> {
    const result = await upsertTrackingSession(token, tracking);

    if (result.ok) {
        setTimeEntryId(tracking.clientSessionId, result.value);
        applySyncState(tracking.clientSessionId, TRACKING_SYNC_STATE.SYNCED, getWindow);

        return TRACKING_SYNC_STATE.SYNCED;
    }

    if (result.error.code === TRACKING_ERROR_CODE.SESSION_EXPIRED) {
        pauseAllSync();
        clearSession();
        stopCaptureTimer();
        stopActivityReportTimer();
        abandonTracking();
        stopIdleWatch();
        emitTrackingStateChanged(getWindow(), null);
        emitSessionInvalidated(getWindow());

        return null;
    }

    const syncState =
        result.error.code === TRACKING_ERROR_CODE.SESSION_REJECTED
            ? TRACKING_SYNC_STATE.REJECTED
            : TRACKING_SYNC_STATE.FAILED;

    applySyncState(failureTarget, syncState, getWindow);

    if (
        syncState === TRACKING_SYNC_STATE.REJECTED &&
        getTracking()?.clientSessionId === failureTarget
    ) {
        stopCaptureTimer();
        stopActivityReportTimer();
        discardCurrentSession(failureTarget);
        stopIdleWatch();
        emitTrackingStateChanged(getWindow(), null);
    }

    return syncState;
}

function syncInBackground(
    tracking: TrackingSession,
    token: string,
    getWindow: () => BrowserWindow | null
): void {
    void syncTracking(tracking, token, getWindow);
}

async function syncSwitch(
    closed: TrackingSession,
    opened: TrackingSession,
    token: string,
    getWindow: () => BrowserWindow | null
): Promise<void> {
    const closedState = await syncTracking(closed, token, getWindow, opened.clientSessionId);

    if (closedState === null) return;
    if (getTracking()?.clientSessionId !== opened.clientSessionId) return;

    const openedState = await syncTracking(opened, token, getWindow);

    if (openedState === TRACKING_SYNC_STATE.SYNCED && closedState !== TRACKING_SYNC_STATE.SYNCED) {
        applySyncState(opened.clientSessionId, closedState, getWindow);
    }
}

export function applyTrackingTransition(
    transition: Transition,
    getWindow: () => BrowserWindow | null
): TrackingResult {
    const result = transition();

    if (!result.ok) {
        return { ok: false, error: result.error };
    }

    const snapshot = toSnapshot(result.value);
    const stored = readSession();

    if (stored) {
        syncInBackground(result.value, stored.token, getWindow);
    }

    emitTrackingStateChanged(getWindow(), snapshot);

    return { ok: true, tracking: snapshot };
}

function startTracked(): void {
    startCaptureTimer();
    startActivityReportTimer();
    startIdleWatch();
}

export function applyTrackingSwitch(
    input: StartTrackingInput,
    userId: string,
    getWindow: () => BrowserWindow | null
): TrackingResult {
    const stored = readSession();

    if (!stored) {
        return { ok: false, error: { code: TRACKING_ERROR_CODE.SESSION_EXPIRED } };
    }

    const current = getTracking();
    const wasRunning = current?.status === TRACKING_STATUS.RUNNING;
    const isSameTask =
        current?.taskId === input.taskId && current.organizationSlug === input.organizationSlug;
    const closeAt = isSameTask ? null : takePendingIdleInstant();
    const result = switchTracking(input, userId, closeAt ?? undefined);

    if (!result.ok) {
        return { ok: false, error: result.error };
    }

    const { closed, opened } = result.value;
    const snapshot = toSnapshot(opened);

    recordTaskTracked(opened.taskId);

    if (!wasRunning) {
        startTracked();
    } else if (closed) {
        reportNowFor(closed);
    }

    if (closed) {
        void syncSwitch(closed, opened, stored.token, getWindow);
    } else {
        syncInBackground(opened, stored.token, getWindow);
    }

    emitTrackingStateChanged(getWindow(), snapshot);

    return { ok: true, tracking: snapshot };
}

export function pauseTrackedSession(
    getWindow: () => BrowserWindow | null,
    at: Instant | null = takePendingIdleInstant()
): TrackingResult {
    const result = applyTrackingTransition(() => pauseTracking(at ?? undefined), getWindow);

    if (result.ok) {
        stopCaptureTimer();
        stopActivityReportTimer();
        stopIdleWatch();
    }

    return result;
}

export function resumeTrackedSession(getWindow: () => BrowserWindow | null): TrackingResult {
    const result = applyTrackingTransition(resumeTracking, getWindow);

    if (result.ok) startTracked();

    return result;
}

export function pauseTrackedSessionAt(at: Instant): TrackingResult {
    return pauseTrackedSession(currentWindow, at);
}

export function excludeIdleSpanFrom(from: Instant): TrackingResult {
    return applyTrackingTransition(() => {
        const paused = pauseTracking(from);

        return paused.ok ? resumeTracking() : paused;
    }, currentWindow);
}

export function registerTrackingHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    windowProvider = getWindow;

    setRetryHandler(async (session) => {
        const stored = readSession();
        if (!stored) return;

        const live = getTracking();
        const target = live?.clientSessionId === session.clientSessionId ? live : session;

        await syncTracking(target, stored.token, getWindow);
    });

    ipc.handle('tracking:get-state', async (): Promise<TrackingResult> => {
        return { ok: true, tracking: getSnapshot() };
    });

    ipc.handle('tracking:start', async (_event, payload: unknown): Promise<TrackingResult> => {
        const parsed = startTrackingPayloadSchema.safeParse(payload);

        if (!parsed.success) {
            return { ok: false, error: { code: TRACKING_ERROR_CODE.UNKNOWN_ERROR } };
        }

        const stored = readSession();

        if (!stored) {
            return { ok: false, error: { code: TRACKING_ERROR_CODE.SESSION_EXPIRED } };
        }

        const result = applyTrackingTransition(
            () => startTracking(parsed.data, stored.userId),
            getWindow
        );
        if (result.ok) {
            startTracked();
            recordTaskTracked(parsed.data.taskId);
        }
        return result;
    });

    ipc.handle('tracking:switch', async (_event, payload: unknown): Promise<TrackingResult> => {
        const parsed = startTrackingPayloadSchema.safeParse(payload);

        if (!parsed.success) {
            return { ok: false, error: { code: TRACKING_ERROR_CODE.UNKNOWN_ERROR } };
        }

        const stored = readSession();

        if (!stored) {
            return { ok: false, error: { code: TRACKING_ERROR_CODE.SESSION_EXPIRED } };
        }

        return applyTrackingSwitch(parsed.data, stored.userId, getWindow);
    });

    ipc.handle('tracking:pause', async (): Promise<TrackingResult> => {
        return pauseTrackedSession(getWindow);
    });

    ipc.handle('tracking:resume', async (): Promise<TrackingResult> => {
        return resumeTrackedSession(getWindow);
    });
}

export function syncRestoredTracking(getWindow: () => BrowserWindow | null): void {
    const tracking = getTracking();
    const stored = readSession();

    if (!tracking || !stored) return;

    syncInBackground(tracking, stored.token, getWindow);
}

export function syncOnQuit(): void {
    stopCaptureTimer();
    stopActivityReportTimer();

    const tracking = getTracking();
    const stored = readSession();

    if (!tracking || !stored) return;

    void upsertTrackingSession(stored.token, tracking);
}
