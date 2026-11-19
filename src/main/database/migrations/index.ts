import { ACTIVITIES_MIGRATION } from './activities';
import { GIT_REMOTES_MIGRATION } from './git-remotes';
import { IDLE_EPISODES_MIGRATION } from './idle-episodes';
import { SCREENSHOTS_MIGRATION } from './screenshots';
import { SUSPICIOUS_ACTIVITY_MIGRATION } from './suspicious-activity';
import { TRACKED_TIME_REPORTS_MIGRATION } from './tracked-time-reports';
import { TRACKING_SESSIONS_MIGRATION } from './tracking-sessions';
import { USB_MIGRATION } from './usb';

export const MIGRATIONS: readonly string[] = [
    ...TRACKING_SESSIONS_MIGRATION,
    ...SCREENSHOTS_MIGRATION,
    ...ACTIVITIES_MIGRATION,
    ...USB_MIGRATION,
    ...TRACKED_TIME_REPORTS_MIGRATION,
    ...GIT_REMOTES_MIGRATION,
    ...IDLE_EPISODES_MIGRATION,
    ...SUSPICIOUS_ACTIVITY_MIGRATION
];
