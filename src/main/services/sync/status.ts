import { SYNC_QUEUE_STATE, type SyncQueueState, type SyncStatus } from '../../../contracts/sync';
import { getControlQueueState } from './control-queue';
import { getMediaQueueState } from '../screenshot';

function isOffline(state: SyncQueueState): boolean {
    return state === SYNC_QUEUE_STATE.PENDING;
}

export function getSyncStatus(): SyncStatus {
    const controlQueue = getControlQueueState();
    const mediaQueue = getMediaQueueState();

    return {
        controlQueue,
        mediaQueue,
        offline: isOffline(controlQueue) || isOffline(mediaQueue)
    };
}
