import { TRACKING_SESSIONS_MIGRATION } from './tracking-sessions';
import { SCREENSHOTS_MIGRATION } from './screenshots';
import { ACTIVITIES_MIGRATION } from './activities';
import { IDLE_EPISODES_MIGRATION } from './idle-episodes';

export const MIGRATIONS: readonly string[] = [
    ...TRACKING_SESSIONS_MIGRATION,
    ...SCREENSHOTS_MIGRATION,
    ...ACTIVITIES_MIGRATION,
    ...IDLE_EPISODES_MIGRATION
];
