import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import {
    abandonTracking,
    getSnapshot,
    getTracking,
    pauseTracking,
    resumeTracking,
    setSyncState,
    setTimeEntryId,
    startTracking,
    switchTracking,
    toSnapshot
} from '../services/tracking';
import { upsertTrackingSession } from '../services/tracking/api';
import { clearSession, readSession } from '../services/storage';
import { startCaptureTimer, stopCaptureTimer } from '../services/screenshot';
import { startIdleWatch, stopIdleWatch } from '../services/idle';
import { clearPending, markPending } from '../services/sync/control-queue';
import { pauseAllSync } from '../services/sync/account';
import { emitSessionInvalidated } from './auth-events';
import { emitTrackingStateChanged } from './tracking-events';
import type { Outcome } from '../types/global';
import type { Instant, TrackingSession } from '../types/models';
import {
    TRACKING_ERROR_CODE,
    TRACKING_STATUS,
    TRACKING_SYNC_STATE,
    type StartTrackingInput,
    type TrackingError,
    type TrackingResult,
    type TrackingSyncState
} from '../../contracts/tracking';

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
        clearPending(tracking.clientSessionId);

        return TRACKING_SYNC_STATE.SYNCED;
    }

    if (result.error.code === TRACKING_ERROR_CODE.SESSION_EXPIRED) {
        clearPending(tracking.clientSessionId);
        pauseAllSync();
        clearSession();
        abandonTracking();
        stopCaptureTimer();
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

    if (syncState === TRACKING_SYNC_STATE.FAILED) {
        markPending(tracking, token, getWindow, (nextTracking, nextToken, nextGetWindow) =>
            syncTracking(nextTracking, nextToken, nextGetWindow, failureTarget)
        );
    } else {
        clearPending(tracking.clientSessionId);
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
    startIdleWatch();
}

export function applyTrackingSwitch(
    input: StartTrackingInput,
    memberId: string,
    getWindow: () => BrowserWindow | null
): TrackingResult {
    const stored = readSession();

    if (!stored) {
        return { ok: false, error: { code: TRACKING_ERROR_CODE.SESSION_EXPIRED } };
    }

    const wasRunning = getTracking()?.status === TRACKING_STATUS.RUNNING;
    const result = switchTracking(input, memberId);

    if (!result.ok) {
        return { ok: false, error: result.error };
    }

    const { closed, opened } = result.value;
    const snapshot = toSnapshot(opened);

    if (!wasRunning) startTracked();

    if (closed) {
        void syncSwitch(closed, opened, stored.token, getWindow);
    } else {
        syncInBackground(opened, stored.token, getWindow);
    }

    emitTrackingStateChanged(getWindow(), snapshot);

    return { ok: true, tracking: snapshot };
}

export function pauseTrackedSession(getWindow: () => BrowserWindow | null): TrackingResult {
    const result = applyTrackingTransition(pauseTracking, getWindow);

    if (result.ok) {
        stopCaptureTimer();
        stopIdleWatch();
    }

    return result;
}

export function resumeTrackedSession(getWindow: () => BrowserWindow | null): TrackingResult {
    const result = applyTrackingTransition(resumeTracking, getWindow);

    if (result.ok) startTracked();

    return result;
}

export function pauseTrackingAt(at: Instant): TrackingResult {
    const result = applyTrackingTransition(() => pauseTracking(at), currentWindow);

    if (result.ok) stopCaptureTimer();

    return result;
}

export function resumeTrackingAt(at: Instant): TrackingResult {
    const result = applyTrackingTransition(() => resumeTracking(at), currentWindow);

    if (result.ok) startCaptureTimer();

    return result;
}

export function stopTrackingAfterIdle(): TrackingResult {
    stopCaptureTimer();
    stopIdleWatch();

    return { ok: true, tracking: getSnapshot() };
}

export function registerTrackingHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    windowProvider = getWindow;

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
            () => startTracking(parsed.data, stored.memberId),
            getWindow
        );
        if (result.ok) startTracked();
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

        return applyTrackingSwitch(parsed.data, stored.memberId, getWindow);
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

    const tracking = getTracking();
    const stored = readSession();

    if (!tracking || !stored) return;

    void upsertTrackingSession(stored.token, tracking);
}
