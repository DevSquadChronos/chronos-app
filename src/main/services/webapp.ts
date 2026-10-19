import { shell } from 'electron';
import { WEBAPP_ERROR_CODE, type WebAppError } from '@/contracts/webapp';
import type { Outcome } from '@/main/types/global';
import { apiBaseUrl } from './api';
import { listOrganizationTasks } from './workspace';

function isHttpUrl(url: string): boolean {
    try {
        return ['http:', 'https:'].includes(new URL(url).protocol);
    } catch {
        return false;
    }
}

async function openUrl(url: string): Promise<Outcome<true, WebAppError>> {
    if (!isHttpUrl(url)) {
        return { ok: false, error: { code: WEBAPP_ERROR_CODE.UNKNOWN_ERROR } };
    }

    await shell.openExternal(url);
    return { ok: true, value: true };
}

function organizationUrl(organizationSlug: string): string {
    return `${apiBaseUrl()}/${encodeURIComponent(organizationSlug)}`;
}

export async function openTimeEditPage(
    token: string,
    organizationSlug: string,
    taskId: number
): Promise<Outcome<true, WebAppError>> {
    const tasksResult = await listOrganizationTasks(token, organizationSlug);

    if (!tasksResult.ok) return tasksResult;

    const belongsToOrganization = tasksResult.value.some((task) => task.id === taskId);

    if (!belongsToOrganization) {
        return { ok: false, error: { code: WEBAPP_ERROR_CODE.FORBIDDEN } };
    }

    return openUrl(`${organizationUrl(organizationSlug)}/time/edit`);
}

export async function openTaskCreatePage(
    token: string,
    organizationSlug: string
): Promise<Outcome<true, WebAppError>> {
    const tasksResult = await listOrganizationTasks(token, organizationSlug);

    if (!tasksResult.ok) return tasksResult;

    return openUrl(organizationUrl(organizationSlug));
}
