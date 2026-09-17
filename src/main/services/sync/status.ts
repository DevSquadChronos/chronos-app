import { SYNC_QUEUE_STATE, type SyncQueueState, type SyncStatus } from '../../../contracts/sync';
import { getControlQueueState } from './control-queue';
import { getMediaQueueState } from './media-queue';
import { isOnline } from './heartbeat';

function isPending(state: SyncQueueState): boolean {
    return state === SYNC_QUEUE_STATE.PENDING;
}

export function getSyncStatus(): SyncStatus {
    const controlQueue = getControlQueueState();
    const mediaQueue = getMediaQueueState();
    const online = isOnline();

    return {
        controlQueue,
        mediaQueue,
        online,
        offline: !online || isPending(controlQueue) || isPending(mediaQueue)
    };
}
