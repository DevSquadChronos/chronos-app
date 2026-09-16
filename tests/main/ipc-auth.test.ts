import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const revokeSession = vi.fn();
const abandonTracking = vi.fn();
const stopIdleWatch = vi.fn();
const stopCaptureTimer = vi.fn();
const trayListener = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue('/tmp/dtt-app-test') }
}));

vi.mock('../../src/main/services/auth', () => ({
    exchangeGoogleCode: vi.fn(),
    revokeSession: (...args: unknown[]) => revokeSession(...args),
    signInWithPassword: vi.fn(),
    toSessionSummary: (value: unknown) => value,
    validateSession: vi.fn()
}));

vi.mock('../../src/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('../../src/main/services/tracking', () => ({
    abandonTracking: (...args: unknown[]) => abandonTracking(...args)
}));

vi.mock('../../src/main/services/idle', () => ({
    stopIdleWatch: (...args: unknown[]) => stopIdleWatch(...args)
}));

vi.mock('../../src/main/services/screenshot', () => ({
    stopCaptureTimer: (...args: unknown[]) => stopCaptureTimer(...args)
}));

vi.mock('../../src/main/services/google-oauth', () => ({
    GOOGLE_CALLBACK_ERROR: {},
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
        revokeSession.mockReset();
        abandonTracking.mockReset();
        stopIdleWatch.mockReset();
        stopCaptureTimer.mockReset();
        trayListener.mockReset();

        readSession.mockReturnValue({ token: 'token-123', memberId: 'member-1' });
    });

    describe('auth:sign-out', () => {
        it('takes the idle watch and the capture timer down with the session', async () => {
            const handlers = await register(createWindow());

            await handlers['auth:sign-out']({}, {});

            expect(abandonTracking).toHaveBeenCalledTimes(1);
            expect(stopIdleWatch).toHaveBeenCalledTimes(1);
            expect(stopCaptureTimer).toHaveBeenCalledTimes(1);
            expect(clearSession).toHaveBeenCalledTimes(1);
        });

        it('tells the menu bar that tracking ended', async () => {
            const win = createWindow();
            const handlers = await register(win);

            await handlers['auth:sign-out']({}, {});

            expect(trayListener).toHaveBeenCalledWith(null);
            expect(win.webContents.send).toHaveBeenCalledWith('tracking:on-state-changed', null);
        });

        it('stops watching even when nobody was signed in', async () => {
            readSession.mockReturnValue(null);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({ ok: true });
            expect(stopIdleWatch).toHaveBeenCalledTimes(1);
            expect(trayListener).toHaveBeenCalledWith(null);
            expect(revokeSession).not.toHaveBeenCalled();
        });
    });
});
