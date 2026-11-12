import * as activityQueue from './activity-queue';
import * as controlQueue from './control-queue';
import * as mediaQueue from './media-queue';
import * as usbQueue from './usb-queue';
import * as gitRemoteQueue from './git-remote-queue';
import * as suspiciousActivityQueue from './suspicious-activity-queue';
import * as timeReportQueue from './time-report-queue';

export function pauseAllSync(): void {
    controlQueue.pauseAccountSync();
    mediaQueue.pauseAccountSync();
    activityQueue.pauseAccountSync();
    usbQueue.pauseAccountSync();
    gitRemoteQueue.pauseAccountSync();
    suspiciousActivityQueue.pauseAccountSync();
    timeReportQueue.pauseAccountSync();
}

export function resumeAllSync(): void {
    controlQueue.resumeAccountSync();
    mediaQueue.resumeAccountSync();
    activityQueue.resumeAccountSync();
    usbQueue.resumeAccountSync();
    gitRemoteQueue.resumeAccountSync();
    suspiciousActivityQueue.resumeAccountSync();
    timeReportQueue.resumeAccountSync();
}
