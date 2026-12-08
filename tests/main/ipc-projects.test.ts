import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const isKnownOrganization = vi.fn();
const listCreatableProjects = vi.fn();

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('@/main/services/workspace', () => ({
    isKnownOrganization: (...args: unknown[]) => isKnownOrganization(...args)
}));

vi.mock('@/main/services/new-task', () => ({
    listCreatableProjects: (...args: unknown[]) => listCreatableProjects(...args),
    createPinnedTask: vi.fn()
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

function createWindow() {
    return { isDestroyed: () => false, webContents: { send: vi.fn() } };
}

async function register(win: ReturnType<typeof createWindow>) {
    const { registerProjectHandlers } = await import('@/main/ipc/projects');
    const handlers: Record<string, Handler> = {};

    registerProjectHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

describe('projects IPC (DTT-167)', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        isKnownOrganization.mockReset();
        listCreatableProjects.mockReset();
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        isKnownOrganization.mockReturnValue(true);
    });

    it('lists the projects with the stored token', async () => {
        listCreatableProjects.mockResolvedValue({ ok: true, value: [{ id: 7, name: 'Chronos' }] });

        const handlers = await register(createWindow());
        const result = await handlers['projects:list']({}, { organizationSlug: 'atlas-labs' });

        expect(listCreatableProjects).toHaveBeenCalledWith('token-123', 'atlas-labs');
        expect(result).toEqual({ ok: true, projects: [{ id: 7, name: 'Chronos' }] });
    });

    it.each([
        ['a missing payload', undefined],
        ['a bad slug', { organizationSlug: '../x' }],
        ['an extra key', { organizationSlug: 'atlas-labs', url: 'x' }]
    ])('rejects %s without calling the service', async (_label, payload) => {
        const handlers = await register(createWindow());
        const result = await handlers['projects:list']({}, payload);

        expect(result).toEqual({ ok: false, error: { code: 'unknown_error' } });
        expect(listCreatableProjects).not.toHaveBeenCalled();
    });

    it('rejects an organization the member is not known to belong to', async () => {
        isKnownOrganization.mockReturnValue(false);

        const handlers = await register(createWindow());
        const result = await handlers['projects:list']({}, { organizationSlug: 'atlas-labs' });

        expect(result).toEqual({ ok: false, error: { code: 'forbidden' } });
        expect(listCreatableProjects).not.toHaveBeenCalled();
    });

    it('returns session_expired without calling the service when no session is stored', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['projects:list']({}, { organizationSlug: 'atlas-labs' });

        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
        expect(listCreatableProjects).not.toHaveBeenCalled();
    });

    it('clears the session when the backend rejects the token', async () => {
        listCreatableProjects.mockResolvedValue({ ok: false, error: { code: 'session_expired' } });

        const win = createWindow();
        const handlers = await register(win);
        await handlers['projects:list']({}, { organizationSlug: 'atlas-labs' });

        expect(clearSession).toHaveBeenCalledTimes(1);
        expect(win.webContents.send).toHaveBeenCalledWith('auth:on-session-invalidated', {
            reason: 'session_expired'
        });
    });

    it('resolves to unknown_error instead of rejecting when the service throws', async () => {
        listCreatableProjects.mockRejectedValue(new Error('boom'));

        const handlers = await register(createWindow());
        const result = await handlers['projects:list']({}, { organizationSlug: 'atlas-labs' });

        expect(result).toEqual({ ok: false, error: { code: 'unknown_error' } });
    });
});
