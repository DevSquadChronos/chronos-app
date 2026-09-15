import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import {
    abandonSession,
    getSession,
    getSnapshot,
    pauseSession,
    resumeSession,
    setSyncState,
    setTimeEntryId,
    startSession,
    toSnapshot
} from '../services/tracking';
import { upsertTrackingSession } from '../services/tracking/api';
import { clearSession, readSession } from '../services/storage';
import { startCaptureTimer, stopCaptureTimer } from '../services/screenshot';
import { startIdleWatch, stopIdleWatch } from '../services/idle';
import { emitSessionInvalidated, emitTrackingStateChanged } from './session-events';
import type { Outcome } from '../types/global';
import type { Instant, TrackingSession } from '../types/models';
import {
    TRACKING_ERROR_CODE,
    TRACKING_SYNC_STATE,
    type StartTrackingInput,
    type TrackingError,
    type TrackingResult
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

function syncInBackground(session: TrackingSession, token: string): void {
    void upsertTrackingSession(token, session).then((result) => {
        if (result.ok) {
            setTimeEntryId(session.clientSessionId, result.value);

            const updated = setSyncState(session.clientSessionId, TRACKING_SYNC_STATE.SYNCED);
            if (updated) emitTrackingStateChanged(currentWindow(), toSnapshot(updated));
            return;
        }

        if (result.error.code === TRACKING_ERROR_CODE.SESSION_EXPIRED) {
            clearSession();
            abandonSession();
            emitTrackingStateChanged(currentWindow(), null);
            emitSessionInvalidated(currentWindow());
            return;
        }

        const syncState =
            result.error.code === TRACKING_ERROR_CODE.SESSION_REJECTED
                ? TRACKING_SYNC_STATE.REJECTED
                : TRACKING_SYNC_STATE.FAILED;

        const updated = setSyncState(session.clientSessionId, syncState);
        if (updated) emitTrackingStateChanged(currentWindow(), toSnapshot(updated));
    });
}

function runTransition(transition: Transition): TrackingResult {
    const result = transition();

    if (!result.ok) {
        return { ok: false, error: result.error };
    }

    const snapshot = toSnapshot(result.value);
    const stored = readSession();

    if (stored) {
        syncInBackground(result.value, stored.token);
    }

    emitTrackingStateChanged(currentWindow(), snapshot);

    return { ok: true, tracking: snapshot };
}

function startTracked(): void {
    startCaptureTimer();
    startIdleWatch();
}

export function pauseTrackingAt(at: Instant): TrackingResult {
    const result = runTransition(() => pauseSession(at));

    if (result.ok) stopCaptureTimer();

    return result;
}

export function resumeTrackingAt(at: Instant): TrackingResult {
    const result = runTransition(() => resumeSession(at));

    if (result.ok) startCaptureTimer();

    return result;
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

        const result = runTransition(() => startSession(parsed.data, stored.memberId));
        if (result.ok) startTracked();
        return result;
    });

    ipc.handle('tracking:pause', async (): Promise<TrackingResult> => {
        const result = runTransition(pauseSession);
        if (result.ok) {
            stopCaptureTimer();
            stopIdleWatch();
        }
        return result;
    });

    ipc.handle('tracking:resume', async (): Promise<TrackingResult> => {
        const result = runTransition(resumeSession);
        if (result.ok) startTracked();
        return result;
    });
}

export function syncOnQuit(): void {
    stopCaptureTimer();

    const session = getSession();
    const stored = readSession();

    if (!session || !stored) return;

    void upsertTrackingSession(stored.token, session);
}
