import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const listOrganizationTasks = vi.fn();
const openExternal = vi.fn().mockResolvedValue(undefined);

vi.mock('electron', () => ({
    shell: { openExternal: (...args: unknown[]) => openExternal(...args) }
}));

vi.mock('../../src/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('../../src/main/services/workspace', () => ({
    listOrganizations: vi.fn(),
    listOrganizationTasks: (...args: unknown[]) => listOrganizationTasks(...args)
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

function createWindow() {
    return {
        isDestroyed: () => false,
        webContents: { send: vi.fn() }
    };
}

async function register(win: ReturnType<typeof createWindow>) {
    const { registerWebAppHandlers } = await import('../../src/main/ipc/webapp');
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
        process.env.DTT_ADMIN_API_URL = 'https://app.example.com';
        readSession.mockReset().mockReturnValue({ token: 'tok', memberId: 1 });
        clearSession.mockReset();
        listOrganizationTasks.mockReset().mockResolvedValue({ ok: true, value: TASKS });
        openExternal.mockReset().mockResolvedValue(undefined);
    });

    describe('webApp:open-time-edit', () => {
        it('opens the time-edit page for a task that belongs to the organization', async () => {
            const handlers = await register(createWindow());

            const result = await handlers['webApp:open-time-edit'](null, {
                organizationSlug: 'acme',
                taskId: 501
            });

            expect(openExternal).toHaveBeenCalledWith(
                'https://app.example.com/acme/tasks/501/time'
            );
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

    describe('webApp:open-task-create', () => {
        it('opens the task-creation page for an organization the member belongs to', async () => {
            const handlers = await register(createWindow());

            const result = await handlers['webApp:open-task-create'](null, {
                organizationSlug: 'acme'
            });

            expect(openExternal).toHaveBeenCalledWith('https://app.example.com/acme/tasks/new');
            expect(result).toEqual({ ok: true });
        });

        it('rejects an organization the member does not belong to', async () => {
            listOrganizationTasks.mockResolvedValue({ ok: false, error: { code: 'forbidden' } });
            const handlers = await register(createWindow());

            const result = await handlers['webApp:open-task-create'](null, {
                organizationSlug: 'not-mine'
            });

            expect(openExternal).not.toHaveBeenCalled();
            expect(result).toEqual({ ok: false, error: { code: 'forbidden' } });
        });
    });
});
