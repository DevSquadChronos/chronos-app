import type { BrowserWindow } from 'electron';
import { SYNC_QUEUE_STATE, type SyncQueueState } from '../../../contracts/sync';
import { TRACKING_SYNC_STATE, type TrackingSyncState } from '../../../contracts/tracking';
import type { TrackingSession } from '../../types/models';
import { notifySyncStateChanged } from './events';

export type SyncAttempt = (
    tracking: TrackingSession,
    token: string,
    getWindow: () => BrowserWindow | null
) => Promise<TrackingSyncState | null>;

interface PendingEntry {
    tracking: TrackingSession;
    token: string;
    getWindow: () => BrowserWindow | null;
    attemptSync: SyncAttempt;
}

const pending = new Map<string, PendingEntry>();
let paused = false;

export function markPending(
    tracking: TrackingSession,
    token: string,
    getWindow: () => BrowserWindow | null,
    attemptSync: SyncAttempt
): void {
    if (paused) return;

    pending.set(tracking.clientSessionId, { tracking, token, getWindow, attemptSync });
    notifySyncStateChanged();
}

export function clearPending(clientSessionId: string): void {
    if (!pending.delete(clientSessionId)) return;

    notifySyncStateChanged();
}

export function getControlQueueState(): SyncQueueState {
    if (paused) return SYNC_QUEUE_STATE.PAUSED;

    return pending.size === 0 ? SYNC_QUEUE_STATE.IDLE : SYNC_QUEUE_STATE.PENDING;
}

export function pauseAccountSync(): void {
    paused = true;
    pending.clear();
    notifySyncStateChanged();
}

export function resumeAccountSync(): void {
    paused = false;
    notifySyncStateChanged();
}

export async function retryPending(): Promise<void> {
    if (paused || pending.size === 0) return;

    await Promise.all(
        [...pending.values()].map(async (entry) => {
            const result = await entry.attemptSync(entry.tracking, entry.token, entry.getWindow);

            if (result !== TRACKING_SYNC_STATE.FAILED) {
                clearPending(entry.tracking.clientSessionId);
            }
        })
    );
}
