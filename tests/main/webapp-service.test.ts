import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WEBAPP_ERROR_CODE } from '@/contracts/webapp';

const openExternal = vi.fn();
const listOrganizationTasks = vi.fn();
const readTimeEntries = vi.fn();

vi.mock('electron', () => ({
    shell: { openExternal: (...args: unknown[]) => openExternal(...args) }
}));

vi.mock('@/main/services/workspace', () => ({
    listOrganizationTasks: (...args: unknown[]) => listOrganizationTasks(...args)
}));

vi.mock('@/main/services/time-entries', () => ({
    readTimeEntries: (...args: unknown[]) => readTimeEntries(...args)
}));

const BASE_URL = 'https://admin.example.test';
const TOKEN = 'token-123';
const SLUG = 'atlas-labs';
const TASK_ID = 501;

function entry(id: number, taskId: number, startedAt: string) {
    return {
        id,
        startedAt,
        endedAt: null,
        trackedSeconds: 60,
        project: { id: 7, name: 'Mobile App' },
        task: { id: taskId, title: 'Offline sync' }
    };
}

function tasksWith(taskId: number) {
    return {
        ok: true,
        value: [{ id: taskId, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } }]
    };
}

async function load() {
    vi.resetModules();

    return import('@/main/services/webapp');
}

describe('webapp service', () => {
    const originalBaseUrl = process.env.CHRONOS_ADMIN_API_URL;

    beforeEach(() => {
        process.env.CHRONOS_ADMIN_API_URL = BASE_URL;
        openExternal.mockReset().mockResolvedValue(undefined);
        listOrganizationTasks.mockReset().mockResolvedValue(tasksWith(TASK_ID));
        readTimeEntries.mockReset().mockResolvedValue({ ok: true, value: [] });
    });

    afterEach(() => {
        if (originalBaseUrl === undefined) {
            delete process.env.CHRONOS_ADMIN_API_URL;
        } else {
            process.env.CHRONOS_ADMIN_API_URL = originalBaseUrl;
        }
    });

    describe('openDashboard', () => {
        it('opens the organization dashboard in the browser', async () => {
            const { openDashboard } = await load();

            await expect(openDashboard(SLUG)).resolves.toEqual({ ok: true, value: true });
            expect(openExternal).toHaveBeenCalledWith(`${BASE_URL}/${SLUG}/dashboard`);
        });

        it('encodes the organization slug in the URL', async () => {
            const { openDashboard } = await load();

            await openDashboard('atlas labs/eu');

            expect(openExternal).toHaveBeenCalledWith(`${BASE_URL}/atlas%20labs%2Feu/dashboard`);
        });

        it('refuses a base URL that is not http or https', async () => {
            process.env.CHRONOS_ADMIN_API_URL = 'file:///tmp/admin';
            const { openDashboard } = await load();

            await expect(openDashboard(SLUG)).resolves.toEqual({
                ok: false,
                error: { code: WEBAPP_ERROR_CODE.UNKNOWN_ERROR }
            });
            expect(openExternal).not.toHaveBeenCalled();
        });

        it('refuses a base URL that cannot be parsed', async () => {
            process.env.CHRONOS_ADMIN_API_URL = 'not a url';
            const { openDashboard } = await load();

            await expect(openDashboard(SLUG)).resolves.toEqual({
                ok: false,
                error: { code: WEBAPP_ERROR_CODE.UNKNOWN_ERROR }
            });
            expect(openExternal).not.toHaveBeenCalled();
        });

        it('rejects when the browser cannot be opened', async () => {
            openExternal.mockRejectedValue(new Error('no browser'));
            const { openDashboard } = await load();

            await expect(openDashboard(SLUG)).rejects.toThrow('no browser');
        });
    });

    describe('openTimeEditPage', () => {
        it('opens the time edit page for the latest entry of the task today', async () => {
            readTimeEntries.mockResolvedValue({
                ok: true,
                value: [
                    entry(11, TASK_ID, '2026-11-17T08:00:00.000Z'),
                    entry(12, TASK_ID, '2026-11-17T10:30:00.000Z'),
                    entry(13, 999, '2026-11-17T11:00:00.000Z')
                ]
            });
            const { openTimeEditPage } = await load();

            const result = await openTimeEditPage(TOKEN, SLUG, TASK_ID);

            expect(result).toEqual({ ok: true, value: true });
            expect(listOrganizationTasks).toHaveBeenCalledWith(TOKEN, SLUG);
            expect(readTimeEntries).toHaveBeenCalledWith(TOKEN, SLUG);
            expect(openExternal).toHaveBeenCalledTimes(1);
            const opened = new URL(openExternal.mock.calls[0][0]);
            expect(opened.origin + opened.pathname).toBe(`${BASE_URL}/${SLUG}/time/edit`);
            expect(opened.searchParams.get('entry')).toBe('12');
        });

        it('opens the time edit page without an entry when the task has no entry today', async () => {
            readTimeEntries.mockResolvedValue({
                ok: true,
                value: [entry(13, 999, '2026-11-17T11:00:00.000Z')]
            });
            const { openTimeEditPage } = await load();

            await openTimeEditPage(TOKEN, SLUG, TASK_ID);

            expect(openExternal).toHaveBeenCalledWith(`${BASE_URL}/${SLUG}/time/edit`);
        });

        it('opens the time edit page without an entry when the entries cannot be read', async () => {
            readTimeEntries.mockResolvedValue({ ok: false, error: { code: 'network_error' } });
            const { openTimeEditPage } = await load();

            const result = await openTimeEditPage(TOKEN, SLUG, TASK_ID);

            expect(result).toEqual({ ok: true, value: true });
            expect(openExternal).toHaveBeenCalledWith(`${BASE_URL}/${SLUG}/time/edit`);
        });

        it('refuses a task that does not belong to the organization', async () => {
            const { openTimeEditPage } = await load();

            const result = await openTimeEditPage(TOKEN, SLUG, 777);

            expect(result).toEqual({ ok: false, error: { code: WEBAPP_ERROR_CODE.FORBIDDEN } });
            expect(readTimeEntries).not.toHaveBeenCalled();
            expect(openExternal).not.toHaveBeenCalled();
        });

        it('passes the task list failure through without opening anything', async () => {
            const failure = { ok: false, error: { code: 'session_expired' } };
            listOrganizationTasks.mockResolvedValue(failure);
            const { openTimeEditPage } = await load();

            await expect(openTimeEditPage(TOKEN, SLUG, TASK_ID)).resolves.toBe(failure);
            expect(openExternal).not.toHaveBeenCalled();
        });

        it('refuses a base URL that is not http or https', async () => {
            process.env.CHRONOS_ADMIN_API_URL = 'javascript:alert(1)';
            const { openTimeEditPage } = await load();

            const result = await openTimeEditPage(TOKEN, SLUG, TASK_ID);

            expect(result).toEqual({ ok: false, error: { code: WEBAPP_ERROR_CODE.UNKNOWN_ERROR } });
            expect(openExternal).not.toHaveBeenCalled();
        });

        it('rejects when the browser cannot be opened', async () => {
            openExternal.mockRejectedValue(new Error('no browser'));
            const { openTimeEditPage } = await load();

            await expect(openTimeEditPage(TOKEN, SLUG, TASK_ID)).rejects.toThrow('no browser');
        });
    });
});
