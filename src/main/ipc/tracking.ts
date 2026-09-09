import type { BrowserWindow, IpcMain } from 'electron';
import {
    abandonSession,
    discardSession,
    getSession,
    getSnapshot,
    pauseSession,
    resumeSession,
    setSyncState,
    startSession,
    switchSession,
    toSnapshot
} from '../services/tracking';
import { upsertTrackingSession } from '../services/tracking-api';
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

const SLUG_SHAPE = /^[a-z0-9][a-z0-9-]*$/;
const SLUG_MAX_LENGTH = 64;
const DISPLAY_MAX_LENGTH = 255;

type Transition = () => Outcome<TrackingSession, TrackingError>;

function isValidSlug(value: unknown): value is string {
    return (
        typeof value === 'string' &&
        value.length > 0 &&
        value.length <= SLUG_MAX_LENGTH &&
        SLUG_SHAPE.test(value)
    );
}

function isValidTaskId(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isValidDisplayText(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0 && value.length <= DISPLAY_MAX_LENGTH;
}

function toStartInput(payload: unknown): StartTrackingInput | null {
    if (!payload || typeof payload !== 'object') return null;

    const raw = payload as Record<string, unknown>;

    if (
        !isValidSlug(raw.organizationSlug) ||
        !isValidTaskId(raw.taskId) ||
        !isValidDisplayText(raw.taskTitle) ||
        !isValidDisplayText(raw.projectName)
    ) {
        return null;
    }

    return {
        organizationSlug: raw.organizationSlug,
        taskId: raw.taskId,
        taskTitle: raw.taskTitle,
        projectName: raw.projectName
    };
}

function syncInBackground(
    session: TrackingSession,
    token: string,
    getWindow: () => BrowserWindow | null,
    failureTarget: string = session.clientSessionId
): void {
    void upsertTrackingSession(token, session).then((result) => {
        if (result.ok) {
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
        const input = toStartInput(payload);

        if (!input) {
            return { ok: false, error: { code: TRACKING_ERROR_CODE.UNKNOWN_ERROR } };
        }

        const stored = readSession();

        if (!stored) {
            return { ok: false, error: { code: TRACKING_ERROR_CODE.SESSION_EXPIRED } };
        }

        return runTransition(() => startSession(input, stored.memberId), getWindow);
    });

    ipc.handle('tracking:switch', async (_event, payload: unknown): Promise<TrackingResult> => {
        const input = toStartInput(payload);

        if (!input) {
            return { ok: false, error: { code: TRACKING_ERROR_CODE.UNKNOWN_ERROR } };
        }

        const stored = readSession();

        if (!stored) {
            return { ok: false, error: { code: TRACKING_ERROR_CODE.SESSION_EXPIRED } };
        }

        const result = switchSession(input, stored.memberId);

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

    ipc.handle('tracking:discard', async (): Promise<TrackingResult> => {
        discardSession();
        emitTrackingStateChanged(getWindow(), null);

        return { ok: true, tracking: null };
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
