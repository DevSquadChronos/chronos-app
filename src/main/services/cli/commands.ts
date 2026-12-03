import { z } from 'zod';
import { CLI_COMMAND, CLI_ERROR_CODE } from '@/contracts/cli';
import type {
    CliError,
    CliRequest,
    CliResponse,
    CliResult,
    CliTaskMatch,
    CliTrackingNote
} from '@/contracts/cli';
import type { BaseError } from '@/contracts/errors';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import type { WorkspaceTask } from '@/contracts/organizations';
import type { TimelineEntry } from '@/contracts/time-entries';
import { TRACKING_ERROR_CODE, TRACKING_STATUS } from '@/contracts/tracking';
import type { StartTrackingInput, TrackingResult } from '@/contracts/tracking';
import { isCalendarDate, localDate, localDayWindow } from '@/helpers/calendar';
import { activeTimeZone } from '@/helpers/timezone';
import { CLI_REQUEST_TIMEOUT_MS } from '@/main/constants/cli';
import { getActiveOrganizationSlug } from '@/main/services/active-organization';
import { readTimeEntries } from '@/main/services/time-entries';
import { readTimeReport, readTimeSummary } from '@/main/services/time-summary';
import { getSnapshot, getTracking } from '@/main/services/tracking';
import { mergeTimelineEntries } from '@/main/services/tracking/timeline';
import { isKnownOrganization, listOrganizationTasks } from '@/main/services/workspace';
import type { CliDeps } from '@/main/types/cli';
import type { Outcome } from '@/main/types/global';

const MAX_CANDIDATES = 10;

const organizationSchema = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-]*$/);
const taskSchema = z.string().trim().min(1).max(255);
const dateSchema = z.string().refine(isCalendarDate);

const requestSchema = z.discriminatedUnion('command', [
    z.object({ command: z.literal(CLI_COMMAND.STATUS) }),
    z.object({ command: z.literal(CLI_COMMAND.TASKS), search: z.string().max(255).optional() }),
    z.object({ command: z.literal(CLI_COMMAND.START), task: taskSchema }),
    z.object({ command: z.literal(CLI_COMMAND.SWITCH), task: taskSchema }),
    z.object({ command: z.literal(CLI_COMMAND.STOP) }),
    z.object({ command: z.literal(CLI_COMMAND.PAUSE) }),
    z.object({ command: z.literal(CLI_COMMAND.RESUME) }),
    z.object({ command: z.literal(CLI_COMMAND.HOURS) }),
    z.object({ command: z.literal(CLI_COMMAND.ENTRIES), date: dateSchema.optional() })
]);

const envelopeSchema = z.object({ organization: organizationSchema.optional() }).loose();

type Done = Outcome<CliResult, CliError>;

type Failure = { ok: false; error: CliError };

const ERROR_MESSAGES: Partial<Record<string, string>> = {
    [TASKS_ERROR_CODE.SESSION_EXPIRED]: 'You are signed out of Chronos. Sign in from the app.',
    [TASKS_ERROR_CODE.NETWORK_ERROR]: 'Chronos could not reach the server. Try again.',
    [TASKS_ERROR_CODE.FORBIDDEN]: 'You do not have access to that organization.',
    [TASKS_ERROR_CODE.UNKNOWN_ERROR]: 'The Chronos server had a problem. Try again.',
    [TRACKING_ERROR_CODE.NOT_TRACKING]: 'No timer is running.',
    [TRACKING_ERROR_CODE.NOT_RUNNING]: 'The timer is not running.',
    [TRACKING_ERROR_CODE.NOT_PAUSED]: 'The timer is not paused.',
    [TRACKING_ERROR_CODE.ALREADY_TRACKING]: 'A timer is already running.',
    [TRACKING_ERROR_CODE.SESSION_REJECTED]: 'Chronos rejected this tracking session.'
};

const DEFAULT_MESSAGE = 'Something went wrong. Try again.';

function fail(code: CliError['code'], extra: Omit<CliError, 'code'> = {}): Failure {
    return {
        ok: false,
        error: { code, message: ERROR_MESSAGES[code] ?? DEFAULT_MESSAGE, ...extra }
    };
}

function fromBaseError(error: BaseError<string>): Failure {
    const message = ERROR_MESSAGES[error.code] ?? DEFAULT_MESSAGE;

    switch (error.code) {
        case TASKS_ERROR_CODE.SESSION_EXPIRED:
            return fail(CLI_ERROR_CODE.SIGNED_OUT, { message });
        case TASKS_ERROR_CODE.NETWORK_ERROR:
            return fail(CLI_ERROR_CODE.NETWORK_ERROR, { message });
        case TASKS_ERROR_CODE.FORBIDDEN:
            return fail(CLI_ERROR_CODE.FORBIDDEN, { message });
        case TRACKING_ERROR_CODE.NOT_TRACKING:
        case TRACKING_ERROR_CODE.NOT_RUNNING:
        case TRACKING_ERROR_CODE.NOT_PAUSED:
            return fail(CLI_ERROR_CODE.NOT_TRACKING, { message });
        default:
            return fail(CLI_ERROR_CODE.UNKNOWN_ERROR, { message });
    }
}

function fromTracking(result: TrackingResult, note?: CliTrackingNote): Done {
    return result.ok
        ? {
              ok: true,
              value: { kind: 'tracking', tracking: result.tracking, ...(note ? { note } : {}) }
          }
        : fromBaseError(result.error);
}

function toMatch(task: WorkspaceTask): CliTaskMatch {
    return {
        id: task.id,
        title: task.title,
        projectName: task.project.name,
        jiraKey: task.jiraKey
    };
}

export function matchTasks(tasks: WorkspaceTask[], query: string): WorkspaceTask[] {
    const needle = query.trim().replace(/^#/, '').toLowerCase();

    if (/^\d+$/.test(needle)) {
        return tasks.filter((task) => task.id === Number(needle));
    }

    const byKey = tasks.filter((task) => task.jiraKey?.toLowerCase() === needle);

    if (byKey.length > 0) {
        return byKey;
    }

    const exact = tasks.filter((task) => task.title.toLowerCase() === needle);

    if (exact.length > 0) {
        return exact;
    }

    return tasks.filter((task) => task.title.toLowerCase().includes(needle));
}

function withLiveSeconds(entries: TimelineEntry[], now: number): TimelineEntry[] {
    return entries.map((entry) =>
        entry.endedAt === null
            ? {
                  ...entry,
                  trackedSeconds: Math.max(
                      0,
                      Math.floor((now - Date.parse(entry.startedAt)) / 1000)
                  )
              }
            : entry
    );
}

function liveTodaySeconds(storedSeconds: number, organization: string): number {
    const tracking = getSnapshot();

    if (!tracking || tracking.organizationSlug !== organization) {
        return storedSeconds;
    }

    const elapsedMs =
        tracking.durationMs +
        (tracking.runningSince === null ? 0 : Math.max(0, Date.now() - tracking.runningSince));

    return Math.floor((Math.max(0, storedSeconds * 1000 - tracking.durationMs) + elapsedMs) / 1000);
}

export function createCliCommandHandler(deps: CliDeps): (payload: unknown) => Promise<CliResponse> {
    let cacheOwner: string | null = null;
    const lastTasks = new Map<string, WorkspaceTask[]>();

    function forgetOtherUsers(): void {
        const owner = deps.sessionUserId();

        if (owner === cacheOwner) {
            return;
        }

        cacheOwner = owner;
        lastTasks.clear();
    }

    async function organizationTasks(
        organization: string
    ): Promise<Outcome<WorkspaceTask[], CliError>> {
        const result = await deps.withSession((token) =>
            listOrganizationTasks(token, organization, CLI_REQUEST_TIMEOUT_MS)
        );

        if (result.ok) {
            lastTasks.set(organization, result.value);

            return result;
        }

        const cached = lastTasks.get(organization);

        if (cached && result.error.code === TASKS_ERROR_CODE.NETWORK_ERROR) {
            return { ok: true, value: cached };
        }

        return fromBaseError(result.error);
    }

    async function resolveTask(
        organization: string,
        query: string
    ): Promise<Outcome<WorkspaceTask, CliError>> {
        const tasks = await organizationTasks(organization);

        if (!tasks.ok) {
            return tasks;
        }

        const matches = matchTasks(tasks.value, query);

        if (matches.length === 0) {
            return fail(CLI_ERROR_CODE.TASK_NOT_FOUND, { message: `No task matches "${query}".` });
        }

        if (matches.length > 1) {
            return fail(CLI_ERROR_CODE.TASK_AMBIGUOUS, {
                message: `"${query}" matches ${matches.length} tasks. Use the task id.`,
                candidates: matches.slice(0, MAX_CANDIDATES).map(toMatch)
            });
        }

        return { ok: true, value: matches[0] };
    }

    async function track(organization: string, query: string): Promise<Done> {
        if (!deps.canTrack()) {
            return fail(CLI_ERROR_CODE.SCREEN_RECORDING_REQUIRED, {
                message: 'Chronos needs Screen Recording permission. Open Chronos to allow it.'
            });
        }

        const task = await resolveTask(organization, query);

        if (!task.ok) {
            return task;
        }

        const current = getTracking();
        const isCurrent =
            current?.taskId === task.value.id && current.organizationSlug === organization;

        if (isCurrent) {
            return current.status === TRACKING_STATUS.PAUSED
                ? fromTracking(deps.resumeTrackedSession(), 'resumed')
                : {
                      ok: true,
                      value: { kind: 'tracking', tracking: getSnapshot(), note: 'already_tracking' }
                  };
        }

        const input: StartTrackingInput = {
            organizationSlug: organization,
            taskId: task.value.id,
            taskTitle: task.value.title,
            projectName: task.value.project.name
        };

        return fromTracking(current ? deps.switchTrackedTask(input) : deps.startTrackedTask(input));
    }

    async function listEntries(organization: string, date: string): Promise<Done> {
        const window = localDayWindow(date);
        const isToday = date === localDate(new Date());
        const local = isToday ? deps.localEntriesToday(organization) : [];
        const result = await deps.withSession((token) =>
            readTimeEntries(token, organization, window, CLI_REQUEST_TIMEOUT_MS)
        );
        const server: Outcome<TimelineEntry[], CliError> = result.ok
            ? result
            : fromBaseError(result.error);
        const offline = !server.ok && server.error.code === CLI_ERROR_CODE.NETWORK_ERROR;

        if (!server.ok && (!offline || !isToday)) {
            return server;
        }

        const merged = mergeTimelineEntries({
            server: server.ok ? server.value : [],
            local
        }).entries;

        return {
            ok: true,
            value: {
                kind: 'entries',
                entries: {
                    organization,
                    date,
                    offline,
                    entries: withLiveSeconds(merged, Date.now())
                }
            }
        };
    }

    async function status(organization: string | null): Promise<Done> {
        const tracking = getSnapshot();

        if (!organization) {
            return {
                ok: true,
                value: {
                    kind: 'status',
                    status: { organization: null, tracking, todaySeconds: null, offline: false }
                }
            };
        }

        const report = await deps.withSession((token) =>
            readTimeSummary(token, organization, CLI_REQUEST_TIMEOUT_MS)
        );

        if (!report.ok && report.error.code === TASKS_ERROR_CODE.SESSION_EXPIRED) {
            return fromBaseError(report.error);
        }

        return {
            ok: true,
            value: {
                kind: 'status',
                status: {
                    organization,
                    tracking,
                    todaySeconds: report.ok
                        ? liveTodaySeconds(report.value.todaySeconds, organization)
                        : null,
                    offline: !report.ok && report.error.code === TASKS_ERROR_CODE.NETWORK_ERROR
                }
            }
        };
    }

    function control(request: CliRequest, organization: string | undefined): Done {
        if (organization) {
            const tracking = getTracking();

            if (!isKnownOrganization(organization)) {
                return fail(CLI_ERROR_CODE.FORBIDDEN, { message: ERROR_MESSAGES.forbidden });
            }

            if (tracking && tracking.organizationSlug !== organization) {
                return fail(CLI_ERROR_CODE.NOT_TRACKING, {
                    message: `The running timer belongs to ${tracking.organizationSlug}, not ${organization}.`
                });
            }
        }

        switch (request.command) {
            case CLI_COMMAND.PAUSE:
                return fromTracking(deps.pauseTrackedSession());
            case CLI_COMMAND.RESUME:
                return fromTracking(deps.resumeTrackedSession());
            default:
                return fromTracking(deps.stopTrackedSession());
        }
    }

    async function run(organization: string, request: CliRequest): Promise<Done> {
        switch (request.command) {
            case CLI_COMMAND.TASKS: {
                const tasks = await organizationTasks(organization);

                if (!tasks.ok) {
                    return tasks;
                }

                const listed = request.search
                    ? matchTasks(tasks.value, request.search)
                    : tasks.value;

                return { ok: true, value: { kind: 'tasks', tasks: listed.map(toMatch) } };
            }
            case CLI_COMMAND.START:
            case CLI_COMMAND.SWITCH:
                return track(organization, request.task);
            case CLI_COMMAND.HOURS: {
                const report = await deps.withSession((token) =>
                    readTimeReport(token, organization, CLI_REQUEST_TIMEOUT_MS)
                );

                if (!report.ok) {
                    return fromBaseError(report.error);
                }

                const { summary, activity } = report.value;

                return {
                    ok: true,
                    value: {
                        kind: 'hours',
                        hours: {
                            organization,
                            timezone: activeTimeZone(),
                            summary: {
                                ...summary,
                                todaySeconds: liveTodaySeconds(summary.todaySeconds, organization)
                            },
                            activity
                        }
                    }
                };
            }
            case CLI_COMMAND.ENTRIES:
                return listEntries(organization, request.date ?? localDate(new Date()));
            default:
                return control(request, organization);
        }
    }

    async function dispatch(requested: string | undefined, request: CliRequest): Promise<Done> {
        forgetOtherUsers();

        if (!deps.isSignedIn()) {
            return fail(CLI_ERROR_CODE.SIGNED_OUT, { message: ERROR_MESSAGES.session_expired });
        }

        if (
            request.command === CLI_COMMAND.STOP ||
            request.command === CLI_COMMAND.PAUSE ||
            request.command === CLI_COMMAND.RESUME
        ) {
            return control(request, requested);
        }

        const organization = requested ?? getActiveOrganizationSlug();

        if (organization && !isKnownOrganization(organization)) {
            return fail(CLI_ERROR_CODE.FORBIDDEN, { message: ERROR_MESSAGES.forbidden });
        }

        if (request.command === CLI_COMMAND.STATUS) {
            return status(organization);
        }

        if (!organization) {
            return fail(CLI_ERROR_CODE.NO_ORGANIZATION, {
                message: 'Open Chronos and pick an organization, or pass --org.'
            });
        }

        return run(organization, { ...request, organization });
    }

    return async (payload: unknown): Promise<CliResponse> => {
        const envelope = envelopeSchema.safeParse(payload);
        const parsed = requestSchema.safeParse(payload);

        if (!envelope.success || !parsed.success) {
            return {
                ok: false,
                error: { code: CLI_ERROR_CODE.BAD_REQUEST, message: 'Invalid command.' }
            };
        }

        try {
            const result = await dispatch(envelope.data.organization, parsed.data);

            return result.ok
                ? { ok: true, result: result.value }
                : { ok: false, error: result.error };
        } catch (error) {
            console.error('[cli]', 'command failed', error);

            return {
                ok: false,
                error: { code: CLI_ERROR_CODE.UNKNOWN_ERROR, message: DEFAULT_MESSAGE }
            };
        }
    };
}
