import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const abandonTracking = vi.fn();
const revokeSession = vi.fn();
const trayListener = vi.fn();

vi.mock('../../src/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('../../src/main/services/tracking', () => ({
    abandonTracking: (...args: unknown[]) => abandonTracking(...args)
}));

vi.mock('../../src/main/services/auth', () => ({
    exchangeGoogleCode: vi.fn(),
    revokeSession: (...args: unknown[]) => revokeSession(...args),
    signInWithPassword: vi.fn(),
    toSessionSummary: vi.fn(),
    validateSession: vi.fn()
}));

vi.mock('../../src/main/services/google-oauth', () => ({
    GOOGLE_CALLBACK_ERROR: { NO_ACCOUNT: 'no_account' },
    startGoogleSignInFlow: vi.fn()
}));

vi.mock('../../src/main/services/api', () => ({
    apiBaseUrl: () => 'https://example.test'
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

function createWindow() {
    return {
        isDestroyed: () => false,
        webContents: { send: vi.fn() }
    };
}

async function register(win: ReturnType<typeof createWindow>) {
    const { setTrayTrackingStateListener } = await import('../../src/main/ipc/tracking-events');
    setTrayTrackingStateListener(trayListener);

    const { registerAuthHandlers } = await import('../../src/main/ipc/auth');
    const handlers: Record<string, Handler> = {};

    registerAuthHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

describe('auth IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        abandonTracking.mockReset();
        revokeSession.mockReset();
        trayListener.mockReset();
        readSession.mockReturnValue({ token: 'token-123', memberId: 'member-1' });
    });

    it('tells the menu bar that tracking ended when the member signs out', async () => {
        const win = createWindow();
        const handlers = await register(win);

        await handlers['auth:sign-out'](null, {});

        expect(abandonTracking).toHaveBeenCalledTimes(1);
        expect(clearSession).toHaveBeenCalledTimes(1);
        expect(trayListener).toHaveBeenCalledWith(null);
        expect(win.webContents.send).toHaveBeenCalledWith('tracking:on-state-changed', null);
    });

    it('signs out even when there is no stored session to revoke', async () => {
        readSession.mockReturnValue(null);
        const handlers = await register(createWindow());

        await expect(handlers['auth:sign-out'](null, {})).resolves.toEqual({ ok: true });

        expect(revokeSession).not.toHaveBeenCalled();
        expect(trayListener).toHaveBeenCalledWith(null);
    });
});
