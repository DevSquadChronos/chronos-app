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
    switchSession,
    toSnapshot
} from '../services/tracking';
import { upsertTrackingSession } from '../services/tracking/api';
import { clearSession, readSession } from '../services/storage';
import { emitSessionInvalidated, emitTrackingStateChanged } from './session-events';
import type { Outcome } from '../types/global';
import type { TrackingSession } from '../types/models';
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

function syncInBackground(
    session: TrackingSession,
    token: string,
    getWindow: () => BrowserWindow | null,
    failureTarget: string = session.clientSessionId
): void {
    void upsertTrackingSession(token, session).then((result) => {
        if (result.ok) {
            setTimeEntryId(session.clientSessionId, result.value);

            const updated = setSyncState(session.clientSessionId, TRACKING_SYNC_STATE.SYNCED);
            if (updated) emitTrackingStateChanged(getWindow(), toSnapshot(updated));
            return;
        }

        if (result.error.code === TRACKING_ERROR_CODE.SESSION_EXPIRED) {
            clearSession();
            abandonSession();
            emitTrackingStateChanged(getWindow(), null);
            emitSessionInvalidated(getWindow());
            return;
        }

        const syncState =
            result.error.code === TRACKING_ERROR_CODE.SESSION_REJECTED
                ? TRACKING_SYNC_STATE.REJECTED
                : TRACKING_SYNC_STATE.FAILED;

        const updated = setSyncState(failureTarget, syncState);
        if (updated) emitTrackingStateChanged(getWindow(), toSnapshot(updated));
    });
}

function runTransition(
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

export function registerTrackingHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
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

        return runTransition(() => startSession(parsed.data, stored.memberId), getWindow);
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

        const result = switchSession(parsed.data, stored.memberId);

        if (!result.ok) {
            return { ok: false, error: result.error };
        }

        const { closed, opened } = result.value;
        const snapshot = toSnapshot(opened);

        if (closed) {
            syncInBackground(closed, stored.token, getWindow, opened.clientSessionId);
        }

        syncInBackground(opened, stored.token, getWindow);
        emitTrackingStateChanged(getWindow(), snapshot);

        return { ok: true, tracking: snapshot };
    });

    ipc.handle('tracking:pause', async (): Promise<TrackingResult> => {
        return runTransition(pauseSession, getWindow);
    });

    ipc.handle('tracking:resume', async (): Promise<TrackingResult> => {
        return runTransition(resumeSession, getWindow);
    });
}

export function syncOnQuit(): void {
    const session = getSession();
    const stored = readSession();

    if (!session || !stored) return;

    void upsertTrackingSession(stored.token, session);
}
