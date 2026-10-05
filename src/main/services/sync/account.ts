import * as activityQueue from './activity-queue';
import * as controlQueue from './control-queue';
import * as mediaQueue from './media-queue';
import * as usbQueue from './usb-queue';

export function pauseAllSync(): void {
    controlQueue.pauseAccountSync();
    mediaQueue.pauseAccountSync();
    activityQueue.pauseAccountSync();
    usbQueue.pauseAccountSync();
}

export function resumeAllSync(): void {
    controlQueue.resumeAccountSync();
    mediaQueue.resumeAccountSync();
    activityQueue.resumeAccountSync();
    usbQueue.resumeAccountSync();
}
