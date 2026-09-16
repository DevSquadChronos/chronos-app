import { beforeEach, describe, expect, it, vi } from 'vitest';

const handlers: Record<string, (...args: unknown[]) => unknown> = {};
const appEvents: Record<string, (...args: unknown[]) => unknown> = {};

const pauseTracking = vi.fn();
const checkpointNow = vi.fn();
const syncOnQuit = vi.fn();
const initTray = vi.fn();
const destroyTray = vi.fn();

vi.mock('../../src/main/native/tray', () => ({
    initTray: (...args: unknown[]) => initTray(...args),
    destroyTray: (...args: unknown[]) => destroyTray(...args)
}));

vi.mock('../../src/main/services/tracking', async () => {
    const actual = await vi.importActual<typeof import('../../src/main/services/tracking')>(
        '../../src/main/services/tracking'
    );

    return {
        ...actual,
        pauseTracking: (...args: unknown[]) => pauseTracking(...args),
        checkpointNow: (...args: unknown[]) => checkpointNow(...args)
    };
});

vi.mock('../../src/main/ipc/tracking', async () => {
    const actual = await vi.importActual<typeof import('../../src/main/ipc/tracking')>(
        '../../src/main/ipc/tracking'
    );

    return { ...actual, syncOnQuit: (...args: unknown[]) => syncOnQuit(...args) };
});

vi.mock('electron', () => ({
    app: {
        whenReady: vi.fn().mockResolvedValue(undefined),
        getName: vi.fn().mockReturnValue('Chronos'),
        getVersion: vi.fn().mockReturnValue('0.1.0'),
        getPath: vi.fn().mockReturnValue('/tmp/dtt-app-test'),
        on: vi.fn((event: string, cb: (...args: unknown[]) => unknown) => {
            appEvents[event] = cb;
        }),
        quit: vi.fn(),
        requestSingleInstanceLock: vi.fn().mockReturnValue(true),
        isDefaultProtocolClient: vi.fn().mockReturnValue(false),
        setAsDefaultProtocolClient: vi.fn()
    },
    BrowserWindow: Object.assign(
        vi.fn().mockImplementation(function BrowserWindow() {
            return {
                once: vi.fn(),
                on: vi.fn(),
                isMinimized: vi.fn().mockReturnValue(false),
                isDestroyed: vi.fn().mockReturnValue(false),
                restore: vi.fn(),
                focus: vi.fn(),
                loadURL: vi.fn(),
                loadFile: vi.fn(),
                webContents: {
                    openDevTools: vi.fn(),
                    setWindowOpenHandler: vi.fn(),
                    send: vi.fn()
                }
            };
        }),
        { getAllWindows: vi.fn().mockReturnValue([]) }
    ),
    ipcMain: {
        handle: vi.fn((channel: string, cb: (...args: unknown[]) => unknown) => {
            handlers[channel] = cb;
        })
    },
    shell: {
        openExternal: vi.fn().mockResolvedValue(undefined)
    },
    safeStorage: {
        isEncryptionAvailable: vi.fn().mockReturnValue(false)
    }
}));

describe('main', () => {
    beforeEach(() => {
        vi.resetModules();
        for (const key of Object.keys(handlers)) delete handlers[key];
        for (const key of Object.keys(appEvents)) delete appEvents[key];
        pauseTracking.mockReset();
        checkpointNow.mockReset();
        syncOnQuit.mockReset();
        initTray.mockReset();
        destroyTray.mockReset();
    });

    it('initializes the menu bar Tray once the app is ready', async () => {
        await import('../../src/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        expect(initTray).toHaveBeenCalledTimes(1);
        expect(initTray).toHaveBeenCalledWith(expect.any(Function), expect.any(Function));
    });

    it('destroys the Tray before pausing and syncing the session on quit', async () => {
        await import('../../src/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        appEvents['before-quit']();

        expect(destroyTray).toHaveBeenCalledTimes(1);
        expect(destroyTray.mock.invocationCallOrder[0]).toBeLessThan(
            pauseTracking.mock.invocationCallOrder[0]
        );
    });

    it('registers the app:info IPC handler and returns app metadata', async () => {
        await import('../../src/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        expect(handlers['app:info']).toBeTypeOf('function');
        expect(handlers['app:info']()).toEqual({
            name: 'Chronos',
            version: '0.1.0',
            platform: process.platform
        });
    });

    it('closes the open period before the last sync leaves for the server', async () => {
        await import('../../src/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        appEvents['before-quit']();

        expect(pauseTracking).toHaveBeenCalledTimes(1);
        expect(checkpointNow).toHaveBeenCalledTimes(1);
        expect(syncOnQuit).toHaveBeenCalledTimes(1);

        expect(pauseTracking.mock.invocationCallOrder[0]).toBeLessThan(
            checkpointNow.mock.invocationCallOrder[0]
        );
        expect(checkpointNow.mock.invocationCallOrder[0]).toBeLessThan(
            syncOnQuit.mock.invocationCallOrder[0]
        );
    });
});
