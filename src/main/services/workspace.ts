import { z } from 'zod';
import {
    TASKS_ERROR_CODE,
    type OrganizationSummary,
    type TasksError,
    type TasksErrorCode,
    type WorkspaceTask
} from '../../contracts/organizations';
import type { Outcome } from '../types/global';
import { HTTP_STATUS } from '../constants/http-status';
import { api } from './api';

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

function localDayWindow(): { from: string; to: string } {
    const from = new Date();
    from.setHours(0, 0, 0, 0);

    const to = new Date(from);
    to.setDate(to.getDate() + 1);

    return { from: from.toISOString(), to: to.toISOString() };
}

const workspaceTaskSchema = z
    .object({
        id: idSchema,
        title: nameSchema,
        project: z.object({ id: idSchema, name: nameSchema }),
        tracked_seconds_today: z.number().int().min(0).catch(0)
    })
    .transform(({ tracked_seconds_today: trackedSecondsToday, ...task }): WorkspaceTask => ({
        ...task,
        trackedSecondsToday
    }));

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

function httpErrorCode(status: number): TasksErrorCode {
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

    switch (result.kind) {
        case 'success':
            return {
                ok: true,
                value: parseValidEntries(
                    organizationsEnvelopeSchema.parse(result.data).organizations,
                    organizationSummarySchema
                )
            };
        case 'network-error':
            return { ok: false, error: { code: TASKS_ERROR_CODE.NETWORK_ERROR } };
        case 'http-error':
            return { ok: false, error: { code: httpErrorCode(result.status) } };
    }
}

export async function listOrganizationTasks(
    token: string,
    organizationSlug: string
): Promise<Outcome<WorkspaceTask[], TasksError>> {
    const day = localDayWindow();
    const query = new URLSearchParams({ from: day.from, to: day.to });
    const path = `/api/organizations/${encodeURIComponent(organizationSlug)}/tasks?${query}`;
    const result = await api.get<unknown>(path, { token });

    switch (result.kind) {
        case 'success':
            return {
                ok: true,
                value: parseValidEntries(
                    tasksEnvelopeSchema.parse(result.data).tasks,
                    workspaceTaskSchema
                )
            };
        case 'network-error':
            return { ok: false, error: { code: TASKS_ERROR_CODE.NETWORK_ERROR } };
        case 'http-error':
            return { ok: false, error: { code: httpErrorCode(result.status) } };
    }
}
