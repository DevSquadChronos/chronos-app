import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUpdateStatus = vi.fn();
const checkForUpdates = vi.fn();
const quitAndInstall = vi.fn();

vi.mock('@/main/services/updates/store', () => ({
    getUpdateStatus: (...args: unknown[]) => getUpdateStatus(...args)
}));

vi.mock('@/main/services/updates/updater', () => ({
    checkForUpdates: (...args: unknown[]) => checkForUpdates(...args),
    quitAndInstall: (...args: unknown[]) => quitAndInstall(...args)
}));

type Handler = (event: unknown) => unknown;

const idle = { state: 'idle', version: null, percent: null, message: null };

function createWindow() {
    const webContents = { send: vi.fn() };

    return { win: { isDestroyed: () => false, webContents }, webContents };
}

async function register(win: ReturnType<typeof createWindow>['win']) {
    const { registerUpdateHandlers } = await import('@/main/ipc/updates');
    const handlers: Record<string, Handler> = {};

    registerUpdateHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

beforeEach(() => {
    vi.clearAllMocks();
    getUpdateStatus.mockReturnValue(idle);
});

describe('ipc/updates', () => {
    it('returns the current status to the main window', async () => {
        const { win, webContents } = createWindow();
        const handlers = await register(win);

        const result = handlers['updates:get-status']({ sender: webContents });

        expect(result).toEqual(idle);
    });

    it('rejects a non main-window sender', async () => {
        const { win } = createWindow();
        const handlers = await register(win);

        expect(() => handlers['updates:get-status']({ sender: { send: vi.fn() } })).toThrow(
            'unauthorized sender'
        );
    });

    it('triggers a check and returns its status', async () => {
        const { win, webContents } = createWindow();
        const handlers = await register(win);

        checkForUpdates.mockResolvedValue({ ...idle, state: 'checking' });

        const result = await handlers['updates:check']({ sender: webContents });

        expect(checkForUpdates).toHaveBeenCalledTimes(1);
        expect(result).toEqual({ ...idle, state: 'checking' });
    });

    it('installs on request from the main window', async () => {
        const { win, webContents } = createWindow();
        const handlers = await register(win);

        handlers['updates:quit-and-install']({ sender: webContents });

        expect(quitAndInstall).toHaveBeenCalledTimes(1);
    });

    it('rejects install from a non main-window sender', async () => {
        const { win } = createWindow();
        const handlers = await register(win);

        expect(() => handlers['updates:quit-and-install']({ sender: { send: vi.fn() } })).toThrow(
            'unauthorized sender'
        );
        expect(quitAndInstall).not.toHaveBeenCalled();
    });
});
