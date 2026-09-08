import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const listOrganizations = vi.fn();

vi.mock('../../src/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('../../src/main/services/workspace', () => ({
    listOrganizations: (...args: unknown[]) => listOrganizations(...args),
    listOrganizationTasks: vi.fn()
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

function createIpc() {
    const handlers: Record<string, Handler> = {};

    return {
        handlers,
        ipc: {
            handle: (channel: string, handler: Handler) => {
                handlers[channel] = handler;
            }
        }
    };
}

function createWindow() {
    return {
        isDestroyed: () => false,
        webContents: { send: vi.fn() }
    };
}

async function register(win: ReturnType<typeof createWindow> | null) {
    const { registerOrganizationHandlers } = await import('../../src/main/ipc/organizations');
    const { handlers, ipc } = createIpc();

    registerOrganizationHandlers(ipc as never, () => win as never);

    return handlers;
}

describe('organizations IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        listOrganizations.mockReset();
    });

    it('registers the organizations:list channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['organizations:list']).toBeTypeOf('function');
    });

    it('returns session_expired without calling the backend when no session is stored', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['organizations:list']({});

        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
        expect(listOrganizations).not.toHaveBeenCalled();
    });

    it('returns the organizations on success', async () => {
        readSession.mockReturnValue({ token: 'token-123' });
        listOrganizations.mockResolvedValue({
            ok: true,
            value: [
                { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member', isCurrent: true }
            ]
        });

        const handlers = await register(createWindow());
        const result = await handlers['organizations:list']({});

        expect(listOrganizations).toHaveBeenCalledWith('token-123');
        expect(result).toEqual({
            ok: true,
            organizations: [
                { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member', isCurrent: true }
            ]
        });
    });

    it('clears the session and notifies the window when the backend rejects the token', async () => {
        readSession.mockReturnValue({ token: 'expired' });
        listOrganizations.mockResolvedValue({ ok: false, error: { code: 'session_expired' } });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers['organizations:list']({});

        expect(clearSession).toHaveBeenCalledTimes(1);
        expect(win.webContents.send).toHaveBeenCalledWith('auth:on-session-invalidated', {
            reason: 'session_expired'
        });
        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
    });

    it('passes other failures through without clearing the session', async () => {
        readSession.mockReturnValue({ token: 'token-123' });
        listOrganizations.mockResolvedValue({ ok: false, error: { code: 'network_error' } });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers['organizations:list']({});

        expect(clearSession).not.toHaveBeenCalled();
        expect(win.webContents.send).not.toHaveBeenCalled();
        expect(result).toEqual({ ok: false, error: { code: 'network_error' } });
    });
});
