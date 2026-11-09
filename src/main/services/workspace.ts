import { z } from 'zod';
import {
    TASKS_ERROR_CODE,
    type OrganizationSummary,
    type TasksError,
    type TasksErrorCode,
    type WorkspaceTask
} from '@/contracts/organizations';
import type { Outcome } from '@/main/types/global';
import { HTTP_STATUS } from '@/main/constants/http-status';
import { api, organizationPath, toOutcome } from './api';
import { buildPeriodWindows, TIME_SUMMARY_PERIOD } from '@/helpers/periods';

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
        calendar_event_id: z.string().min(1).nullable().catch(null)
    })
    .transform(
        ({
            jira_key: jiraKey,
            tracked_seconds_today: trackedSecondsToday,
            requested_by: requestedBy,
            pinned_today: pinnedToday,
            calendar_event_id: calendarEventId,
            ...task
        }): WorkspaceTask => ({
            ...task,
            jiraKey,
            trackedSecondsToday,
            lastTrackedAt: null,
            requestedBy,
            pinnedToday,
            calendarEventId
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
    if (!Array.isArray(value)) return [];

    return value.reduce<z.output<Schema>[]>((entries, entry) => {
        const parsed = schema.safeParse(entry);
        if (parsed.success) entries.push(parsed.data);
        return entries;
    }, []);
}

let knownOrganizationSlugs = new Set<string>();

export function isKnownOrganization(slug: string): boolean {
    return knownOrganizationSlugs.has(slug);
}

export function forgetKnownOrganizations(): void {
    knownOrganizationSlugs = new Set();
}

export function httpErrorCode(status: number): TasksErrorCode {
    if (status === HTTP_STATUS.UNAUTHORIZED) return TASKS_ERROR_CODE.SESSION_EXPIRED;
    if (status === HTTP_STATUS.FORBIDDEN || status === HTTP_STATUS.NOT_FOUND) {
        return TASKS_ERROR_CODE.FORBIDDEN;
    }
    return TASKS_ERROR_CODE.UNKNOWN_ERROR;
}

export async function listOrganizations(
    token: string
): Promise<Outcome<OrganizationSummary[], TasksError>> {
    const result = await api.get<unknown>('/api/organizations', { token });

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
    organizationSlug: string
): Promise<Outcome<WorkspaceTask[], TasksError>> {
    const { from, to } = buildPeriodWindows()[TIME_SUMMARY_PERIOD.TODAY];
    const query = new URLSearchParams({ from, to });
    const result = await api.get<unknown>(
        `${organizationPath(organizationSlug, '/tasks')}?${query}`,
        { token }
    );

    return toOutcome(result, {
        value: (data) =>
            parseValidEntries(tasksEnvelopeSchema.parse(data).tasks, workspaceTaskSchema),
        networkError: TASKS_ERROR_CODE.NETWORK_ERROR,
        httpError: httpErrorCode
    });
}
