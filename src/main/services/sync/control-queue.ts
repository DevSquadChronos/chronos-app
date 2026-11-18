import { SYNC_QUEUE_STATE } from '@/contracts/sync';
import type { SyncQueueState } from '@/contracts/sync';
import { discardCurrentSession, listPendingSessions } from '@/main/services/tracking';
import type { TrackingSession } from '@/main/types/models';
import { isBackedOff } from './backoff';
import { notifySyncStateChanged } from './events';

export type RetryHandler = (session: TrackingSession) => Promise<void>;

let paused = false;
let retryHandler: RetryHandler | null = null;

export function setRetryHandler(handler: RetryHandler): void {
    retryHandler = handler;
}

export function getControlQueueState(): SyncQueueState {
    if (paused) {
        return SYNC_QUEUE_STATE.PAUSED;
    }

    return listPendingSessions().length === 0 ? SYNC_QUEUE_STATE.IDLE : SYNC_QUEUE_STATE.PENDING;
}

export function pauseAccountSync(): void {
    paused = true;
    notifySyncStateChanged();
}

export function resumeAccountSync(): void {
    paused = false;
    notifySyncStateChanged();
}

export async function retryPending(): Promise<void> {
    if (paused || !retryHandler) {
        return;
    }

    const pending = listPendingSessions().filter(
        (session) => !isBackedOff(session.clientSessionId)
    );

    if (pending.length === 0) {
        return;
    }

    await Promise.all(pending.map((session) => retryHandler!(session)));
}

export function isControlQueuePaused(): boolean {
    return paused;
}

export function discardPending(): void {
    for (const session of listPendingSessions()) {
        discardCurrentSession(session.clientSessionId);
    }
}
