import * as activityQueue from './activity-queue';
import * as controlQueue from './control-queue';
import * as mediaQueue from './media-queue';

export function pauseAllSync(): void {
    controlQueue.pauseAccountSync();
    mediaQueue.pauseAccountSync();
    activityQueue.pauseAccountSync();
}

export function resumeAllSync(): void {
    controlQueue.resumeAccountSync();
    mediaQueue.resumeAccountSync();
    activityQueue.resumeAccountSync();
}
