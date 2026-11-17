import type { Migration } from '@/main/types/database';
import { TRACKING_SESSIONS_MIGRATION } from './tracking-sessions';
import { SCREENSHOTS_MIGRATION } from './screenshots';
import { ACTIVITIES_MIGRATION } from './activities';
import { USB_MIGRATION } from './usb';
import { TRACKED_TIME_REPORTS_MIGRATION } from './tracked-time-reports';
import { GIT_REMOTES_MIGRATION } from './git-remotes';
import { IDLE_EPISODES_MIGRATION } from './idle-episodes';

/** The `user_version` the baseline schema stamps. */
export const BASELINE_VERSION = 1;

/**
 * The schema as it stood when migrations started being versioned. Frozen: a db
 * below `BASELINE_VERSION` gets it (plus the legacy integrity-column and
 * drifted-queue repairs), every other change goes in `MIGRATIONS`.
 */
export const BASELINE_SCHEMA: readonly string[] = [
    ...TRACKING_SESSIONS_MIGRATION,
    ...SCREENSHOTS_MIGRATION,
    ...ACTIVITIES_MIGRATION,
    ...USB_MIGRATION,
    ...TRACKED_TIME_REPORTS_MIGRATION,
    ...GIT_REMOTES_MIGRATION,
    ...IDLE_EPISODES_MIGRATION
];

/**
 * Every schema change after the baseline, numbered from `BASELINE_VERSION + 1`
 * with no gaps. Append only: a shipped step is never edited, since installed apps
 * have already applied it. Keep rows (`ALTER TABLE … ADD COLUMN`, copy into a new
 * table) — a step that drops a table drops data an update was carrying.
 */
export const MIGRATIONS: readonly Migration[] = [];
