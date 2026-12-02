import { CLI_COMMAND } from '@/contracts/cli';
import type { CliCommand, CliError, CliResult, CliStatus, PeriodActivity } from '@/contracts/cli';
import type { TimelineEntry } from '@/contracts/time-entries';
import type { TrackingSnapshot } from '@/contracts/tracking';
import { localClock, localDate } from '@/helpers/calendar';
import { splitDuration } from '@/helpers/duration';

const UNSAFE_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;

export function clean(text: string): string {
    return text.replace(UNSAFE_CHARACTERS, '');
}

export function formatDuration(seconds: number): string {
    const { hours, minutes } = splitDuration(seconds * 1000);

    return hours > 0 ? `${hours}h ${String(minutes).padStart(2, '0')}m` : `${minutes}m`;
}

export function activePercent(activity: PeriodActivity): number | null {
    const measured = activity.trackedSeconds - activity.manualSeconds;

    if (measured <= 0) {
        return null;
    }

    const active = Math.max(0, measured - activity.idleSeconds);

    return Math.round((active / measured) * 100);
}

function taskTodayMs(tracking: TrackingSnapshot, now: number): number {
    const open = tracking.runningSince === null ? 0 : Math.max(0, now - tracking.runningSince);

    return tracking.dailyBaselineMs + tracking.durationMs + open;
}

function trackingLine(tracking: TrackingSnapshot | null, now: number): string {
    if (!tracking) {
        return 'No timer running.';
    }

    const label = tracking.status === 'running' ? 'Running' : 'Paused';
    const elapsed = formatDuration(Math.floor(taskTodayMs(tracking, now) / 1000));

    return `${label}: ${clean(tracking.task.title)} (${clean(tracking.task.projectName)}) · ${elapsed} today`;
}

function todayLine(status: CliStatus): string {
    if (!status.organization) {
        return 'Today: open Chronos and pick an organization to see it.';
    }

    if (status.todaySeconds === null) {
        return `Today: unavailable${status.offline ? ', Chronos is offline' : ''} (${clean(status.organization)})`;
    }

    return `Today: ${formatDuration(status.todaySeconds)} (${clean(status.organization)})`;
}

function entryLine(entry: TimelineEntry): string {
    const nextDay =
        entry.endedAt !== null &&
        localDate(new Date(entry.endedAt)) !== localDate(new Date(entry.startedAt));
    const end = entry.endedAt ? `${localClock(entry.endedAt)}${nextDay ? ' (+1d)' : ''}` : 'now  ';
    const id = entry.id > 0 ? `#${entry.id}` : 'not synced yet';
    const label = entry.project
        ? `${clean(entry.project.name)} / ${clean(entry.task?.title ?? '(no task)')}`
        : 'PTO';

    return `${localClock(entry.startedAt)}–${end}  ${formatDuration(entry.trackedSeconds).padStart(7)}  ${label}  ${id}`;
}

function periodLine(label: string, trackedSeconds: number, activity: PeriodActivity): string {
    const active = activePercent(activity);

    return [
        `${label.padEnd(10)}${formatDuration(trackedSeconds).padStart(8)}`,
        `active ${active === null ? '—' : `${active}%`}`,
        `idle ${formatDuration(activity.idleSeconds)}`,
        `manual ${formatDuration(activity.manualSeconds)}`
    ].join('   ');
}

const TRACKING_VERBS: Partial<Record<CliCommand, string>> = {
    [CLI_COMMAND.START]: 'Started',
    [CLI_COMMAND.SWITCH]: 'Switched to',
    [CLI_COMMAND.PAUSE]: 'Paused',
    [CLI_COMMAND.RESUME]: 'Resumed',
    [CLI_COMMAND.STOP]: 'Stopped'
};

export function formatResult(
    command: CliCommand,
    result: CliResult,
    now: number = Date.now()
): string {
    switch (result.kind) {
        case 'status':
            return [trackingLine(result.status.tracking, now), todayLine(result.status)].join('\n');
        case 'tasks':
            if (result.tasks.length === 0) {
                return 'No tasks found.';
            }

            return result.tasks
                .map(
                    (task) =>
                        `${String(task.id).padStart(6)}  ${task.jiraKey ? `${clean(task.jiraKey)}  ` : ''}${clean(task.projectName)} / ${clean(task.title)}`
                )
                .join('\n');
        case 'tracking': {
            if (command === CLI_COMMAND.STOP || !result.tracking) {
                return 'Timer stopped.';
            }

            const verb =
                result.note === 'already_tracking'
                    ? 'Already tracking'
                    : result.note === 'resumed'
                      ? 'Resumed'
                      : (TRACKING_VERBS[command] ?? 'Tracking');

            return `${verb} #${result.tracking.task.id} ${clean(result.tracking.task.title)} (${clean(result.tracking.task.projectName)}).`;
        }
        case 'hours': {
            const { summary, activity, organization, timezone } = result.hours;

            return [
                periodLine('Today', summary.todaySeconds, activity.today),
                periodLine('This week', summary.weekSeconds, activity.week),
                periodLine('This month', summary.monthSeconds, activity.month),
                `(${clean(organization)}; days in your Mac's timezone ${timezone}, like the app; active excludes manual time)`
            ].join('\n');
        }
        case 'entries': {
            const { entries, date, offline } = result.entries;
            const notice = offline ? ['Chronos is offline: showing only time not synced yet.'] : [];

            if (entries.length === 0) {
                return [...notice, `No entries on ${date}.`].join('\n');
            }

            const total = entries.reduce((sum, entry) => sum + entry.trackedSeconds, 0);

            return [
                ...notice,
                ...entries.map(entryLine),
                `Total ${formatDuration(total)} on ${clean(date)}`
            ].join('\n');
        }
    }
}

export function formatError(error: CliError): string {
    const lines = [clean(error.message ?? `Error: ${error.code}`)];

    for (const candidate of error.candidates ?? []) {
        lines.push(
            `  ${String(candidate.id).padStart(6)}  ${clean(candidate.projectName)} / ${clean(candidate.title)}`
        );
    }

    return lines.join('\n');
}
