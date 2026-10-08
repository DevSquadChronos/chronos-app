import * as activityQueue from './activity-queue';
import * as controlQueue from './control-queue';
import * as mediaQueue from './media-queue';
import * as timeReportQueue from './time-report-queue';

export function pauseAllSync(): void {
    controlQueue.pauseAccountSync();
    mediaQueue.pauseAccountSync();
    activityQueue.pauseAccountSync();
    timeReportQueue.pauseAccountSync();
}

export function resumeAllSync(): void {
    controlQueue.resumeAccountSync();
    mediaQueue.resumeAccountSync();
    activityQueue.resumeAccountSync();
    timeReportQueue.resumeAccountSync();
}
