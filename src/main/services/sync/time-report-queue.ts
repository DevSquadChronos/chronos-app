import { SYNC_QUEUE_STATE } from '@/contracts/sync';
import type { SyncQueueState } from '@/contracts/sync';
import { notifySyncStateChanged } from './events';

let paused = false;
let hasPending: () => boolean = () => false;

export function setTimeReportQueuePendingProvider(provider: () => boolean): void {
    hasPending = provider;
}

export function isTimeReportQueuePaused(): boolean {
    return paused;
}

export function pauseAccountSync(): void {
    paused = true;
    notifySyncStateChanged();
}

export function resumeAccountSync(): void {
    paused = false;
    notifySyncStateChanged();
}

export function getTimeReportQueueState(): SyncQueueState {
    if (paused) {
        return SYNC_QUEUE_STATE.PAUSED;
    }

    return hasPending() ? SYNC_QUEUE_STATE.PENDING : SYNC_QUEUE_STATE.IDLE;
}
