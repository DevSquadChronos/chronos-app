import { TRACKING_SESSIONS_MIGRATION } from './tracking-sessions';
import { SCREENSHOTS_MIGRATION } from './screenshots';
import { ACTIVITIES_MIGRATION } from './activities';
import { USB_MIGRATION } from './usb';
import { TRACKED_TIME_REPORTS_MIGRATION } from './tracked-time-reports';
import { GIT_REMOTES_MIGRATION } from './git-remotes';
import { IDLE_EPISODES_MIGRATION } from './idle-episodes';
import { SUSPICIOUS_ACTIVITY_MIGRATION } from './suspicious-activity';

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
