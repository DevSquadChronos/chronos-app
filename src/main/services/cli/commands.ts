import { z } from 'zod';
import {
    CLI_COMMAND,
    CLI_ERROR_CODE,
    type CliEntryChanges,
    type CliEntryDraft,
    type CliError,
    type CliRequest,
    type CliResponse,
    type CliResult,
    type CliTaskMatch,
    type CliTrackingNote
} from '@/contracts/cli';
import { TASKS_ERROR_CODE, type WorkspaceTask } from '@/contracts/organizations';
import {
    TRACKING_ERROR_CODE,
    TRACKING_STATUS,
    type StartTrackingInput,
    type TrackingResult
} from '@/contracts/tracking';
import type { TimelineEntry } from '@/contracts/time-entries';
import type { BaseError } from '@/contracts/errors';
import {
    isCalendarDate,
    isValidTimeZone,
    zonedDate,
    zonedDayWindow,
    zonedInstant
} from '@/helpers/zoned-time';
import { getActiveOrganizationSlug } from '@/main/services/active-organization';
import { validateSession } from '@/main/services/auth';
import { isKnownOrganization, listOrganizationTasks } from '@/main/services/workspace';
import { readTimeReport, readTimeSummary } from '@/main/services/time-summary';
import { CLI_REQUEST_TIMEOUT_MS } from '@/main/constants/cli';
import { createTimeEntry, readTimeEntries, updateTimeEntry } from '@/main/services/time-entries';
import { getSnapshot, getTracking } from '@/main/services/tracking';
import { mergeTimelineEntries } from '@/main/services/tracking/timeline';
import type { TimeEntryWrite, TimeEntryWriteError } from '@/main/types/time-entries';
import type { Outcome } from '@/main/types/global';
import type { CliDeps } from '@/main/types/cli';

const MAX_CANDIDATES = 10;

const organizationSchema = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-]*$/);
const taskSchema = z.string().trim().min(1).max(255);
const dateSchema = z.string().refine(isCalendarDate);
const clockSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const endClockSchema = z.union([clockSchema, z.literal('24:00')]);
const reasonSchema = z.string().trim().min(1).max(500);

const requestSchema = z.discriminatedUnion('command', [
    z.object({ command: z.literal(CLI_COMMAND.STATUS) }),
    z.object({ command: z.literal(CLI_COMMAND.TASKS), search: z.string().max(255).optional() }),
    z.object({ command: z.literal(CLI_COMMAND.START), task: taskSchema }),
    z.object({ command: z.literal(CLI_COMMAND.SWITCH), task: taskSchema }),
    z.object({ command: z.literal(CLI_COMMAND.STOP) }),
    z.object({ command: z.literal(CLI_COMMAND.PAUSE) }),
    z.object({ command: z.literal(CLI_COMMAND.RESUME) }),
    z.object({ command: z.literal(CLI_COMMAND.HOURS) }),
    z.object({ command: z.literal(CLI_COMMAND.ENTRIES), date: dateSchema.optional() }),
    z
        .object({
            command: z.literal(CLI_COMMAND.ADD),
            task: taskSchema,
            date: dateSchema.optional(),
            from: clockSchema,
            to: endClockSchema,
            reason: reasonSchema,
            overwrite: z.boolean()
        })
        .refine((add) => add.to > add.from),
    z
        .object({
            command: z.literal(CLI_COMMAND.EDIT),
            entryId: z.number().int().positive(),
            date: dateSchema.optional(),
            task: taskSchema.optional(),
            from: clockSchema.optional(),
            to: endClockSchema.optional(),
            reason: reasonSchema,
            overwrite: z.boolean()
        })
        .refine(
            (edit) =>
                (edit.from !== undefined || edit.to !== undefined || edit.task !== undefined) &&
                (edit.from === undefined || edit.to === undefined || edit.to > edit.from)
        )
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

function fromWriteError(error: TimeEntryWriteError): Failure {
    switch (error.code) {
        case 'validation_failed': {
            const { version, ...fields } = error.fields ?? {};

            return fail(CLI_ERROR_CODE.VALIDATION_FAILED, {
                message: version
                    ? 'This entry changed somewhere else. Run `chronos entries` and try again.'
                    : 'Chronos did not accept the entry.',
                fields
            });
        }
        case 'not_found':
            return fail(CLI_ERROR_CODE.ENTRY_NOT_FOUND, { message: 'That entry was not found.' });
        case 'timed_out':
        case TASKS_ERROR_CODE.NETWORK_ERROR:
            return fail(CLI_ERROR_CODE.TIMED_OUT, {
                message:
                    'Chronos could not confirm the entry was saved. Run `chronos entries` before you try again.'
            });
        case 'unsupported':
            return fail(CLI_ERROR_CODE.UNSUPPORTED, {
                message: 'This Chronos server does not support manual entries from the CLI yet.'
            });
        case TASKS_ERROR_CODE.FORBIDDEN:
            return fail(CLI_ERROR_CODE.FORBIDDEN, { message: "You can't change this entry." });
        case 'organization_missing':
            return fail(CLI_ERROR_CODE.FORBIDDEN, {
                message: 'That organization is no longer available. Open Chronos to refresh it.'
            });
        default:
            return fromBaseError(error);
    }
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

    if (byKey.length > 0) return byKey;

    const exact = tasks.filter((task) => task.title.toLowerCase() === needle);

    if (exact.length > 0) return exact;

    return tasks.filter((task) => task.title.toLowerCase().includes(needle));
}

function machineTimeZone(): string {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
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

    if (!tracking || tracking.organizationSlug !== organization) return storedSeconds;

    const elapsedMs =
        tracking.durationMs +
        (tracking.runningSince === null ? 0 : Math.max(0, Date.now() - tracking.runningSince));

    return Math.floor((Math.max(0, storedSeconds * 1000 - tracking.durationMs) + elapsedMs) / 1000);
}

export function createCliCommandHandler(deps: CliDeps): (payload: unknown) => Promise<CliResponse> {
    let cacheOwner: string | null = null;
    let lastProfileTimeZone: string | null = null;
    const lastTasks = new Map<string, WorkspaceTask[]>();

    function forgetOtherUsers(): void {
        const owner = deps.sessionUserId();

        if (owner === cacheOwner) return;

        cacheOwner = owner;
        lastProfileTimeZone = null;
        lastTasks.clear();
    }

    async function profileTimeZone(strict = false): Promise<Outcome<string, CliError>> {
        const result = await deps.withSession((token) =>
            validateSession(token, CLI_REQUEST_TIMEOUT_MS)
        );

        if (result.ok) {
            const timeZone = result.value.timezone;

            if (timeZone && isValidTimeZone(timeZone)) {
                lastProfileTimeZone = timeZone;

                return { ok: true, value: timeZone };
            }
        } else if (result.error.code === TASKS_ERROR_CODE.SESSION_EXPIRED) {
            return fromBaseError(result.error);
        }

        if (lastProfileTimeZone) return { ok: true, value: lastProfileTimeZone };

        if (strict) {
            return fail(CLI_ERROR_CODE.NETWORK_ERROR, {
                message:
                    'Chronos could not load the timezone of your profile, so it saved nothing. Try again.'
            });
        }

        return { ok: true, value: machineTimeZone() };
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

        if (!tasks.ok) return tasks;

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

        if (!task.ok) return task;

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

    async function serverEntries(
        organization: string,
        date: string,
        timeZone: string
    ): Promise<Outcome<TimelineEntry[], CliError>> {
        const result = await deps.withSession((token) =>
            readTimeEntries(
                token,
                organization,
                zonedDayWindow(date, timeZone),
                CLI_REQUEST_TIMEOUT_MS
            )
        );

        return result.ok ? result : fromBaseError(result.error);
    }

    async function listEntries(
        organization: string,
        date: string,
        timeZone: string
    ): Promise<Done> {
        const window = zonedDayWindow(date, timeZone);
        const isToday = date === zonedDate(new Date(), timeZone);
        const local = isToday ? deps.localEntriesToday(organization, window) : [];
        const server = await serverEntries(organization, date, timeZone);
        const offline = !server.ok && server.error.code === CLI_ERROR_CODE.NETWORK_ERROR;

        if (!server.ok && (!offline || !isToday)) return server;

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
                    timezone: timeZone,
                    offline,
                    entries: withLiveSeconds(merged, Date.now())
                }
            }
        };
    }

    async function write(
        organization: string,
        timeZone: string,
        send: (token: string) => Promise<Outcome<TimelineEntry, TimeEntryWriteError>>
    ): Promise<Done> {
        const result = await deps.withSession(send);

        if (!result.ok) return fromWriteError(result.error);

        deps.notifyTimeDataChanged(organization);

        return { ok: true, value: { kind: 'entry', entry: result.value, timezone: timeZone } };
    }

    async function add(
        organization: string,
        timeZone: string,
        draft: CliEntryDraft
    ): Promise<Done> {
        const task = await resolveTask(organization, draft.task);

        if (!task.ok) return task;

        const date = draft.date ?? zonedDate(new Date(), timeZone);
        const entry: TimeEntryWrite = {
            date,
            startedAt: zonedInstant(date, draft.from, timeZone),
            endedAt: zonedInstant(date, draft.to, timeZone),
            projectId: task.value.project.id,
            taskId: task.value.id,
            reason: draft.reason,
            overwrite: draft.overwrite
        };

        return write(organization, timeZone, (token) =>
            createTimeEntry(token, organization, entry, CLI_REQUEST_TIMEOUT_MS)
        );
    }

    async function edit(
        organization: string,
        timeZone: string,
        changes: CliEntryChanges
    ): Promise<Done> {
        const date = changes.date ?? zonedDate(new Date(), timeZone);
        const window = zonedDayWindow(date, timeZone);
        const entries = await serverEntries(organization, date, timeZone);

        if (!entries.ok) return entries;

        const current = entries.value.find((entry) => entry.id === changes.entryId);

        if (!current || current.endedAt === null || current.project.id === null) {
            return fail(CLI_ERROR_CODE.ENTRY_NOT_FOUND, {
                message: `Entry ${changes.entryId} was not found on ${date}, or it is still running.`
            });
        }

        if (!current.version) {
            return fail(CLI_ERROR_CODE.UNSUPPORTED, {
                message: 'This Chronos server does not support editing entries from the CLI yet.'
            });
        }

        let projectId = current.project.id;
        let taskId = current.task?.id ?? null;

        if (changes.task) {
            const task = await resolveTask(organization, changes.task);

            if (!task.ok) return task;

            projectId = task.value.project.id;
            taskId = task.value.id;
        }

        if (taskId === null) {
            return fail(CLI_ERROR_CODE.VALIDATION_FAILED, {
                message: 'This entry has no task. Pass --task.'
            });
        }

        const endedAt = changes.to ? zonedInstant(date, changes.to, timeZone) : current.endedAt;

        if (Date.parse(endedAt) > Date.parse(window.to)) {
            return fail(CLI_ERROR_CODE.VALIDATION_FAILED, {
                message: `Entry ${changes.entryId} ends after ${date}. Pass --to with a time on that day (24:00 at the latest).`
            });
        }

        const entry: TimeEntryWrite = {
            date,
            startedAt: changes.from
                ? zonedInstant(date, changes.from, timeZone)
                : current.startedAt,
            endedAt,
            projectId,
            taskId,
            reason: changes.reason,
            overwrite: changes.overwrite,
            version: current.version
        };

        return write(organization, timeZone, (token) =>
            updateTimeEntry(token, organization, changes.entryId, entry, CLI_REQUEST_TIMEOUT_MS)
        );
    }

    async function withTimeZone(
        run: (timeZone: string) => Promise<Done>,
        strict = false
    ): Promise<Done> {
        const timeZone = await profileTimeZone(strict);

        return timeZone.ok ? run(timeZone.value) : timeZone;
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

                if (!tasks.ok) return tasks;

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

                if (!report.ok) return fromBaseError(report.error);

                const { summary, activity } = report.value;

                return {
                    ok: true,
                    value: {
                        kind: 'hours',
                        hours: {
                            organization,
                            timezone: machineTimeZone(),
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
                return withTimeZone((timeZone) =>
                    listEntries(
                        organization,
                        request.date ?? zonedDate(new Date(), timeZone),
                        timeZone
                    )
                );
            case CLI_COMMAND.ADD:
                return withTimeZone((timeZone) => add(organization, timeZone, request), true);
            case CLI_COMMAND.EDIT:
                return withTimeZone((timeZone) => edit(organization, timeZone, request), true);
            default:
                return control(request, organization);
        }
    }

    async function dispatch(requested: string | undefined, request: CliRequest): Promise<Done> {
        forgetOtherUsers();

        if (!deps.isSignedIn())
            return fail(CLI_ERROR_CODE.SIGNED_OUT, { message: ERROR_MESSAGES.session_expired });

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

        if (request.command === CLI_COMMAND.STATUS) return status(organization);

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
