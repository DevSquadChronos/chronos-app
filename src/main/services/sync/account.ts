import * as controlQueue from './control-queue';
import * as mediaQueue from './media-queue';

export function pauseAllSync(): void {
    controlQueue.pauseAccountSync();
    mediaQueue.pauseAccountSync();
}

export function resumeAllSync(): void {
    controlQueue.resumeAccountSync();
    mediaQueue.resumeAccountSync();
}
