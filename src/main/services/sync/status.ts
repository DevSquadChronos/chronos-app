import { SYNC_QUEUE_STATE } from '@/contracts/sync';
import type { SyncQueueState, SyncStatus } from '@/contracts/sync';
import { getActivityQueueState } from './activity-queue';
import { getControlQueueState } from './control-queue';
import { isOnline } from './heartbeat';
import { getMediaQueueState } from './media-queue';
import { getTimeReportQueueState } from './time-report-queue';

function isPending(state: SyncQueueState): boolean {
    return state === SYNC_QUEUE_STATE.PENDING;
}

export function getSyncStatus(): SyncStatus {
    const controlQueue = getControlQueueState();
    const mediaQueue = getMediaQueueState();
    const activityQueue = getActivityQueueState();
    const timeReportQueue = getTimeReportQueueState();
    const online = isOnline();

    return {
        controlQueue,
        mediaQueue,
        activityQueue,
        timeReportQueue,
        online,
        syncStuck:
            online &&
            (isPending(controlQueue) ||
                isPending(mediaQueue) ||
                isPending(activityQueue) ||
                isPending(timeReportQueue))
    };
}
