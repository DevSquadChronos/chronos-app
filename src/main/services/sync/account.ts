import * as activityQueue from './activity-queue';
import * as controlQueue from './control-queue';
import * as gitRemoteQueue from './git-remote-queue';
import * as mediaQueue from './media-queue';
import * as timeReportQueue from './time-report-queue';
import * as usbQueue from './usb-queue';

export function pauseAllSync(): void {
    controlQueue.pauseAccountSync();
    mediaQueue.pauseAccountSync();
    activityQueue.pauseAccountSync();
    usbQueue.pauseAccountSync();
    gitRemoteQueue.pauseAccountSync();
    timeReportQueue.pauseAccountSync();
}

export function resumeAllSync(): void {
    controlQueue.resumeAccountSync();
    mediaQueue.resumeAccountSync();
    activityQueue.resumeAccountSync();
    usbQueue.resumeAccountSync();
    gitRemoteQueue.resumeAccountSync();
    timeReportQueue.resumeAccountSync();
}
