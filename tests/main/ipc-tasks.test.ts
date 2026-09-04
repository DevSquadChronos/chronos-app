import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const listAssignedTasks = vi.fn();

vi.mock('../../src/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('../../src/main/services/workspace', () => ({
    listOrganizations: vi.fn(),
    listAssignedTasks: (...args: unknown[]) => listAssignedTasks(...args)
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

function createWindow() {
    return {
        isDestroyed: () => false,
        webContents: { send: vi.fn() }
    };
}

async function register(win: ReturnType<typeof createWindow>) {
    const { registerTaskHandlers } = await import('../../src/main/ipc/tasks');
    const handlers: Record<string, Handler> = {};

    registerTaskHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

describe('tasks IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        listAssignedTasks.mockReset();
        readSession.mockReturnValue({ token: 'token-123' });
    });

    it('registers the tasks:list-assigned channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['tasks:list-assigned']).toBeTypeOf('function');
    });

    it.each([
        ['a missing payload', undefined],
        ['a non-object payload', 'atlas-labs'],
        ['a non-string slug', { organizationSlug: 42 }],
        ['an empty slug', { organizationSlug: '' }],
        ['a slug with a path traversal segment', { organizationSlug: '../../api/auth/me' }],
        ['a slug with a slash', { organizationSlug: 'atlas/labs' }],
        ['a slug with uppercase characters', { organizationSlug: 'Atlas-Labs' }],
        ['a slug starting with a hyphen', { organizationSlug: '-atlas' }],
        ['an over-long slug', { organizationSlug: 'a'.repeat(65) }]
    ])('rejects %s without calling the backend', async (_label, payload) => {
        const handlers = await register(createWindow());
        const result = await handlers['tasks:list-assigned']({}, payload);

        expect(result).toEqual({ ok: false, error: { code: 'unknown_error' } });
        expect(listAssignedTasks).not.toHaveBeenCalled();
    });

    it('returns session_expired without calling the backend when no session is stored', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['tasks:list-assigned'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
        expect(listAssignedTasks).not.toHaveBeenCalled();
    });

    it('passes a valid slug and the stored token to the service', async () => {
        listAssignedTasks.mockResolvedValue({
            ok: true,
            value: [{ id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } }]
        });

        const handlers = await register(createWindow());
        const result = await handlers['tasks:list-assigned'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(listAssignedTasks).toHaveBeenCalledWith('token-123', 'atlas-labs');
        expect(result).toEqual({
            ok: true,
            tasks: [{ id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } }]
        });
    });

    it('treats an empty assignment list as success', async () => {
        listAssignedTasks.mockResolvedValue({ ok: true, value: [] });

        const handlers = await register(createWindow());
        const result = await handlers['tasks:list-assigned'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual({ ok: true, tasks: [] });
    });

    it('clears the session and notifies the window when the backend rejects the token', async () => {
        listAssignedTasks.mockResolvedValue({ ok: false, error: { code: 'session_expired' } });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers['tasks:list-assigned'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(clearSession).toHaveBeenCalledTimes(1);
        expect(win.webContents.send).toHaveBeenCalledWith('auth:on-session-invalidated', {
            reason: 'session_expired'
        });
        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
    });

    it('passes a forbidden organization through without clearing the session', async () => {
        listAssignedTasks.mockResolvedValue({ ok: false, error: { code: 'forbidden' } });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers['tasks:list-assigned']({}, { organizationSlug: 'other-org' });

        expect(clearSession).not.toHaveBeenCalled();
        expect(win.webContents.send).not.toHaveBeenCalled();
        expect(result).toEqual({ ok: false, error: { code: 'forbidden' } });
    });
});
