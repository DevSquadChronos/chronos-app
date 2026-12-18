import { z } from 'zod';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import type {
    OrganizationSummary,
    TasksError,
    TasksErrorCode,
    WorkspaceTask
} from '@/contracts/organizations';
import type { Timebox } from '@/contracts/timebox';
import { buildPeriodWindows, TIME_SUMMARY_PERIOD } from '@/helpers/periods';
import { localDayKey } from '@/helpers/relative-day';
import { HTTP_STATUS } from '@/main/constants/http-status';
import { TrustedDate } from '@/main/services/clock';
import type { Outcome } from '@/main/types/global';
import { api, organizationPath, toOutcome } from './api';
import { replaceTimeboxes } from './timebox/cache';

const idSchema = z.number().int().positive();
const nameSchema = z.string().min(1);

const organizationSummarySchema = z
    .object({
        id: idSchema,
        slug: nameSchema,
        name: nameSchema,
        role: nameSchema.catch(''),
        is_current: z.boolean().catch(false)
    })
    .transform(({ is_current: isCurrent, ...organization }): OrganizationSummary => ({
        ...organization,
        isCurrent
    }));

export const timeboxSchema = z
    .object({
        task_id: idSchema,
        limit_seconds: z.number().int().positive(),
        counts: z.enum(['today', 'all_time']),
        on_limit: z.enum(['notify', 'notify_and_pause']),
        warn_before_limit: z.boolean(),
        warning_sent: z.boolean().catch(false),
        limit_sent: z.boolean().catch(false)
    })
    .transform((timebox): Timebox => ({
        taskId: timebox.task_id,
        limitSeconds: timebox.limit_seconds,
        counts: timebox.counts,
        onLimit: timebox.on_limit,
        warnBeforeLimit: timebox.warn_before_limit,
        warningSent: timebox.warning_sent,
        limitSent: timebox.limit_sent
    }));

export const workspaceTaskSchema = z
    .object({
        id: idSchema,
        title: nameSchema,
        jira_key: z.string().min(1).nullable().catch(null),
        project: z.object({ id: idSchema, name: nameSchema }),
        tracked_seconds_today: z.number().int().min(0).catch(0),
        requested_by: z
            .object({ id: idSchema, name: nameSchema, avatar: z.string().nullable().catch(null) })
            .nullable()
            .catch(null),
        pinned_today: z.boolean().catch(false),
        calendar_event_id: z.string().min(1).nullable().catch(null),
        tracked_seconds_all_time: z.number().int().min(0).catch(0),
        timebox: timeboxSchema.nullable().catch(null)
    })
    .transform(
        ({
            jira_key: jiraKey,
            tracked_seconds_today: trackedSecondsToday,
            requested_by: requestedBy,
            pinned_today: pinnedToday,
            calendar_event_id: calendarEventId,
            tracked_seconds_all_time: trackedSecondsAllTime,
            timebox,
            ...task
        }): WorkspaceTask => ({
            ...task,
            jiraKey,
            trackedSecondsToday,
            lastTrackedAt: null,
            requestedBy,
            pinnedToday,
            calendarEventId,
            trackedSecondsAllTime,
            timebox
        })
    );

const organizationsEnvelopeSchema = z
    .object({ organizations: z.unknown() })
    .catch({ organizations: [] });

const tasksEnvelopeSchema = z.object({ tasks: z.unknown() }).catch({ tasks: [] });

function parseValidEntries<Schema extends z.ZodType>(
    value: unknown,
    schema: Schema
): z.output<Schema>[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return value.reduce<z.output<Schema>[]>((entries, entry) => {
        const parsed = schema.safeParse(entry);

        if (parsed.success) {
            entries.push(parsed.data);
        }

        return entries;
    }, []);
}

let knownOrganizationSlugs = new Set<string>();

export function isKnownOrganization(slug: string): boolean {
    return knownOrganizationSlugs.has(slug);
}

export function listKnownOrganizationSlugs(): string[] {
    return [...knownOrganizationSlugs];
}

export function forgetKnownOrganizations(): void {
    knownOrganizationSlugs = new Set();
}

export function httpErrorCode(status: number): TasksErrorCode {
    if (status === HTTP_STATUS.UNAUTHORIZED) {
        return TASKS_ERROR_CODE.SESSION_EXPIRED;
    }

    if (status === HTTP_STATUS.FORBIDDEN || status === HTTP_STATUS.NOT_FOUND) {
        return TASKS_ERROR_CODE.FORBIDDEN;
    }

    return TASKS_ERROR_CODE.UNKNOWN_ERROR;
}

export async function listOrganizations(
    token: string,
    timeoutMs?: number
): Promise<Outcome<OrganizationSummary[], TasksError>> {
    const result = await api.get<unknown>('/api/organizations', {
        token,
        ...(timeoutMs ? { timeoutMs } : {})
    });

    const outcome = toOutcome(result, {
        value: (data) =>
            parseValidEntries(
                organizationsEnvelopeSchema.parse(data).organizations,
                organizationSummarySchema
            ),
        networkError: TASKS_ERROR_CODE.NETWORK_ERROR,
        httpError: httpErrorCode
    });

    if (outcome.ok) {
        knownOrganizationSlugs = new Set(outcome.value.map((organization) => organization.slug));
    }

    return outcome;
}

export async function listOrganizationTasks(
    token: string,
    organizationSlug: string,
    timeoutMs?: number
): Promise<Outcome<WorkspaceTask[], TasksError>> {
    const { from, to } = buildPeriodWindows(new TrustedDate())[TIME_SUMMARY_PERIOD.TODAY];
    const query = new URLSearchParams({ from, to });
    const result = await api.get<unknown>(
        `${organizationPath(organizationSlug, '/tasks')}?${query}`,
        { token, ...(timeoutMs ? { timeoutMs } : {}) }
    );

    const outcome = toOutcome(result, {
        value: (data) =>
            parseValidEntries(tasksEnvelopeSchema.parse(data).tasks, workspaceTaskSchema),
        networkError: TASKS_ERROR_CODE.NETWORK_ERROR,
        httpError: httpErrorCode
    });

    if (outcome.ok) {
        replaceTimeboxes(organizationSlug, outcome.value, localDayKey(new TrustedDate()));
    }

    return outcome;
}
