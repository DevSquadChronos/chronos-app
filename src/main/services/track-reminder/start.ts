import { getActiveOrganizationSlug } from '@/main/services/active-organization';
import { listRecentTaskRecords } from '@/main/services/recent-tracked-tasks';
import { readSession } from '@/main/services/storage';
import { getTracking } from '@/main/services/tracking';
import type {
    TrackReminderStartDeps,
    TrackReminderStartOutcome
} from '@/main/types/track-reminder';

let deps: TrackReminderStartDeps | null = null;
let pending: Promise<TrackReminderStartOutcome> | null = null;

function fallback(reason: string): TrackReminderStartOutcome {
    console.info(`[track-reminder] start fallback: ${reason}`);

    return 'fallback';
}

function cancelled(reason: string): TrackReminderStartOutcome {
    console.info(`[track-reminder] start cancelled: ${reason}`);

    return 'cancelled';
}

async function resolveStart(): Promise<TrackReminderStartOutcome> {
    if (getTracking() !== null) return 'busy';

    const slug = getActiveOrganizationSlug();

    if (!deps) return fallback('not configured');
    if (slug === null) return fallback('no active organization');

    const userId = readSession()?.userId;

    if (userId === undefined) return fallback('not signed in');

    const records = listRecentTaskRecords();

    if (records.length === 0) return fallback('no recent task');

    const tasks = await deps.loadTasks(slug);

    if (readSession()?.userId !== userId) return cancelled('session changed');
    if (!tasks.ok) return fallback(`task list failed (${tasks.error.code})`);
    if (getTracking() !== null) return 'busy';
    if (getActiveOrganizationSlug() !== slug) return fallback('organization changed');

    const task = records
        .map((record) => tasks.value.find((candidate) => candidate.id === record.taskId))
        .find((candidate) => candidate !== undefined);

    if (!task) return fallback('recent task not found');

    const result = deps.start(
        {
            organizationSlug: slug,
            taskId: task.id,
            taskTitle: task.title,
            projectName: task.project.name
        },
        userId
    );

    if (!result.ok) return fallback(`start refused (${result.error.code})`);

    return 'started';
}

export function configureTrackReminderStart(value: TrackReminderStartDeps): void {
    deps = value;
}

export function startFromTrackReminder(): Promise<TrackReminderStartOutcome> {
    if (pending) return pending;

    const run = resolveStart()
        .catch((error: unknown) => {
            console.error('[track-reminder] start failed', error);

            return 'fallback' as const;
        })
        .finally(() => {
            pending = null;
        });

    pending = run;

    return run;
}
