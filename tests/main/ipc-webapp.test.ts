import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const listOrganizationTasks = vi.fn();
const isKnownOrganization = vi.fn();
const readTimeEntries = vi.fn();
const openExternal = vi.fn().mockResolvedValue(undefined);

vi.mock('electron', () => ({
    shell: { openExternal: (...args: unknown[]) => openExternal(...args) }
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('@/main/services/workspace', () => ({
    listOrganizations: vi.fn(),
    listOrganizationTasks: (...args: unknown[]) => listOrganizationTasks(...args),
    isKnownOrganization: (...args: unknown[]) => isKnownOrganization(...args)
}));

vi.mock('@/main/services/time-entries', () => ({
    readTimeEntries: (...args: unknown[]) => readTimeEntries(...args)
}));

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

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

function createWindow() {
    return {
        isDestroyed: () => false,
        webContents: { send: vi.fn() }
    };
}

async function register(win: ReturnType<typeof createWindow>) {
    const { registerWebAppHandlers } = await import('@/main/ipc/webapp');
    const handlers: Record<string, Handler> = {};

    registerWebAppHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

const TASKS = [{ id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } }];

describe('webApp ipc handlers', () => {
    beforeEach(() => {
        process.env.CHRONOS_ADMIN_API_URL = 'https://app.example.com';
        readSession.mockReset().mockReturnValue({ token: 'tok', userId: 1 });
        clearSession.mockReset();
        listOrganizationTasks.mockReset().mockResolvedValue({ ok: true, value: TASKS });
        openExternal.mockReset().mockResolvedValue(undefined);
        readTimeEntries.mockReset().mockResolvedValue({ ok: true, value: [] });
        isKnownOrganization.mockReset().mockReturnValue(true);
    });

    describe('webApp:open-integrations', () => {
        it('opens the Chronos Integrations page of a known organization', async () => {
            const handlers = await register(createWindow());

            const result = await handlers['webApp:open-integrations'](null, {
                organizationSlug: 'acme'
            });

            expect(isKnownOrganization).toHaveBeenCalledWith('acme');
            expect(openExternal).toHaveBeenCalledWith(
                'https://app.example.com/acme/settings/integrations'
            );
            expect(result).toEqual({ ok: true });
        });

        it.each([
            ['a missing payload', undefined],
            ['a bad slug', { organizationSlug: '../x' }],
            ['an extra key', { organizationSlug: 'acme', url: 'https://evil.example' }]
        ])('rejects %s without opening anything', async (_label, payload) => {
            const handlers = await register(createWindow());

            const result = await handlers['webApp:open-integrations'](null, payload);

            expect(openExternal).not.toHaveBeenCalled();
            expect(result).toEqual({ ok: false, error: { code: 'forbidden' } });
        });

        it('rejects an organization the member is not known to belong to', async () => {
            isKnownOrganization.mockReturnValue(false);
            const handlers = await register(createWindow());

            const result = await handlers['webApp:open-integrations'](null, {
                organizationSlug: 'acme'
            });

            expect(openExternal).not.toHaveBeenCalled();
            expect(result).toEqual({ ok: false, error: { code: 'forbidden' } });
        });
    });

    describe('webApp:open-time-edit', () => {
        it("opens the edit-time page on the task's latest entry from today", async () => {
            readTimeEntries.mockResolvedValue({
                ok: true,
                value: [
                    entry(41, 501, '2026-10-07T09:00:00.000Z'),
                    entry(43, 501, '2026-10-07T11:00:00.000Z'),
                    entry(42, 502, '2026-10-07T12:00:00.000Z')
                ]
            });
            const handlers = await register(createWindow());

            const result = await handlers['webApp:open-time-edit'](null, {
                organizationSlug: 'acme',
                taskId: 501
            });

            expect(readTimeEntries).toHaveBeenCalledWith('tok', 'acme');
            expect(openExternal).toHaveBeenCalledWith(
                'https://app.example.com/acme/time/edit?entry=43'
            );
            expect(result).toEqual({ ok: true });
        });

        it('opens the edit-time page without an entry when the task has none today', async () => {
            readTimeEntries.mockResolvedValue({
                ok: true,
                value: [entry(42, 502, '2026-10-07T12:00:00.000Z')]
            });
            const handlers = await register(createWindow());

            await handlers['webApp:open-time-edit'](null, {
                organizationSlug: 'acme',
                taskId: 501
            });

            expect(openExternal).toHaveBeenCalledWith('https://app.example.com/acme/time/edit');
        });

        it("still opens the edit-time page when today's entries cannot be read", async () => {
            readTimeEntries.mockResolvedValue({ ok: false, error: { code: 'network_error' } });
            const handlers = await register(createWindow());

            const result = await handlers['webApp:open-time-edit'](null, {
                organizationSlug: 'acme',
                taskId: 501
            });

            expect(openExternal).toHaveBeenCalledWith('https://app.example.com/acme/time/edit');
            expect(result).toEqual({ ok: true });
        });

        it('opens the edit-time page for a task that belongs to the organization', async () => {
            const handlers = await register(createWindow());

            const result = await handlers['webApp:open-time-edit'](null, {
                organizationSlug: 'acme',
                taskId: 501
            });

            expect(openExternal).toHaveBeenCalledWith('https://app.example.com/acme/time/edit');
            expect(result).toEqual({ ok: true });
        });

        it('rejects a task that does not belong to the organization', async () => {
            const handlers = await register(createWindow());

            const result = await handlers['webApp:open-time-edit'](null, {
                organizationSlug: 'acme',
                taskId: 999
            });

            expect(openExternal).not.toHaveBeenCalled();
            expect(result).toEqual({ ok: false, error: { code: 'forbidden' } });
        });

        it('rejects a malformed payload without calling the workspace lookup', async () => {
            const handlers = await register(createWindow());

            const result = await handlers['webApp:open-time-edit'](null, {
                organizationSlug: 'acme',
                taskId: -1
            });

            expect(listOrganizationTasks).not.toHaveBeenCalled();
            expect(openExternal).not.toHaveBeenCalled();
            expect(result).toEqual({ ok: false, error: { code: 'forbidden' } });
        });

        it('rejects when there is no active session', async () => {
            readSession.mockReturnValue(null);
            const handlers = await register(createWindow());

            const result = await handlers['webApp:open-time-edit'](null, {
                organizationSlug: 'acme',
                taskId: 501
            });

            expect(openExternal).not.toHaveBeenCalled();
            expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
        });
    });

    it('no longer exposes a task-create channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['webApp:open-task-create']).toBeUndefined();
    });

    describe('openDashboard (Open Chronos)', () => {
        it('opens the Chronos dashboard page for the organization', async () => {
            const { openDashboard } = await import('@/main/services/webapp');

            const result = await openDashboard('acme');

            expect(result.ok).toBe(true);
            expect(openExternal).toHaveBeenCalledWith('https://app.example.com/acme/dashboard');
        });
    });
});
