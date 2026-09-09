import {
    TASKS_ERROR_CODE,
    type OrganizationSummary,
    type TasksError,
    type TasksErrorCode,
    type WorkspaceTask
} from '../../contracts/organizations';
import type { Outcome } from '../types/global';
import { HTTP_STATUS } from '../constants/http-status';
import { backendFetch } from './auth';

function isNonEmptyString(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0;
}

function isPositiveInteger(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function toOrganizationSummary(value: unknown): OrganizationSummary | null {
    if (!value || typeof value !== 'object') return null;

    const candidate = value as Record<string, unknown>;

    if (
        !isPositiveInteger(candidate.id) ||
        !isNonEmptyString(candidate.slug) ||
        !isNonEmptyString(candidate.name)
    ) {
        return null;
    }

    return {
        id: candidate.id,
        slug: candidate.slug,
        name: candidate.name,
        role: isNonEmptyString(candidate.role) ? candidate.role : '',
        isCurrent: candidate.is_current === true
    };
}

function toWorkspaceTask(value: unknown): WorkspaceTask | null {
    if (!value || typeof value !== 'object') return null;

    const candidate = value as Record<string, unknown>;
    const project = (candidate.project ?? null) as Record<string, unknown> | null;

    if (
        !isPositiveInteger(candidate.id) ||
        !isNonEmptyString(candidate.title) ||
        !project ||
        typeof project !== 'object' ||
        !isPositiveInteger(project.id) ||
        !isNonEmptyString(project.name)
    ) {
        return null;
    }

    return {
        id: candidate.id,
        title: candidate.title,
        project: { id: project.id, name: project.name }
    };
}

function toValidList<T>(value: unknown, map: (item: unknown) => T | null): T[] {
    if (!Array.isArray(value)) return [];

    return value.reduce<T[]>((items, item) => {
        const mapped = map(item);
        if (mapped) items.push(mapped);
        return items;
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
    const result = await backendFetch<{ organizations: unknown }>('/api/organizations', {
        method: 'GET',
        token
    });

    switch (result.kind) {
        case 'success':
            return {
                ok: true,
                value: toValidList(result.data.organizations, toOrganizationSummary)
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
    const path = `/api/organizations/${encodeURIComponent(organizationSlug)}/tasks`;
    const result = await backendFetch<{ tasks: unknown }>(path, { method: 'GET', token });

    switch (result.kind) {
        case 'success':
            return { ok: true, value: toValidList(result.data.tasks, toWorkspaceTask) };
        case 'network-error':
            return { ok: false, error: { code: TASKS_ERROR_CODE.NETWORK_ERROR } };
        case 'http-error':
            return { ok: false, error: { code: httpErrorCode(result.status) } };
    }
}
