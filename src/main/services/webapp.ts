import { shell } from 'electron';
import { WEBAPP_ERROR_CODE } from '@/contracts/webapp';
import type { WebAppError } from '@/contracts/webapp';
import type { Outcome } from '@/main/types/global';
import { apiBaseUrl } from './api';
import { readTimeEntries } from './time-entries';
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

async function latestEntryIdToday(
    token: string,
    organizationSlug: string,
    taskId: number
): Promise<number | null> {
    const entriesResult = await readTimeEntries(token, organizationSlug);

    if (!entriesResult.ok) {
        return null;
    }

    const latest = entriesResult.value
        .filter((entry) => entry.task?.id === taskId)
        .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0];

    return latest?.id ?? null;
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

    if (!tasksResult.ok) {
        return tasksResult;
    }

    const belongsToOrganization = tasksResult.value.some((task) => task.id === taskId);

    if (!belongsToOrganization) {
        return { ok: false, error: { code: WEBAPP_ERROR_CODE.FORBIDDEN } };
    }

    const url = new URL(`${organizationUrl(organizationSlug)}/time/edit`);
    const entryId = await latestEntryIdToday(token, organizationSlug, taskId);

    if (entryId !== null) {
        url.searchParams.set('entry', String(entryId));
    }

    return openUrl(url.toString());
}

export async function openDashboard(organizationSlug: string): Promise<Outcome<true, WebAppError>> {
    return openUrl(`${organizationUrl(organizationSlug)}/dashboard`);
}

export async function openIntegrationsPage(
    organizationSlug: string
): Promise<Outcome<true, WebAppError>> {
    return openUrl(`${organizationUrl(organizationSlug)}/settings/integrations`);
}
