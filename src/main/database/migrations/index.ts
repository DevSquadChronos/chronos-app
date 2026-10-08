import { TRACKING_SESSIONS_MIGRATION } from './tracking-sessions';
import { SCREENSHOTS_MIGRATION } from './screenshots';
import { ACTIVITIES_MIGRATION } from './activities';
import { TRACKED_TIME_REPORTS_MIGRATION } from './tracked-time-reports';

export const MIGRATIONS: readonly string[] = [
    ...TRACKING_SESSIONS_MIGRATION,
    ...SCREENSHOTS_MIGRATION,
    ...ACTIVITIES_MIGRATION,
    ...TRACKED_TIME_REPORTS_MIGRATION
];
