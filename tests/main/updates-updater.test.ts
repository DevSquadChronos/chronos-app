import { beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (arg?: unknown) => void;

const handlers: Record<string, Handler> = {};

const autoUpdater = {
    autoDownload: false,
    autoInstallOnAppQuit: true,
    on: vi.fn((event: string, cb: Handler) => {
        handlers[event] = cb;
    }),
    checkForUpdates: vi.fn<[], Promise<unknown>>().mockResolvedValue(undefined),
    quitAndInstall: vi.fn()
};

vi.mock('electron-updater', () => ({ autoUpdater }));

async function load() {
    const updater = await import('@/main/services/updates/updater');
    const store = await import('@/main/services/updates/store');

    updater.initUpdater();

    return { updater, store };
}

beforeEach(() => {
    vi.resetModules();
    for (const key of Object.keys(handlers)) delete handlers[key];
    autoUpdater.checkForUpdates.mockClear().mockResolvedValue(undefined);
    autoUpdater.quitAndInstall.mockClear();
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
});

describe('updates/updater', () => {
    it('configures background download without auto-install', async () => {
        await load();

        expect(autoUpdater.autoDownload).toBe(true);
        expect(autoUpdater.autoInstallOnAppQuit).toBe(false);
    });

    it('maps update-available to available state with version', async () => {
        const { store } = await load();

        handlers['update-available']({ version: '1.2.3' });

        expect(store.getUpdateStatus()).toEqual({
            state: 'available',
            version: '1.2.3',
            percent: null,
            message: null
        });
    });

    it('maps download-progress to downloading with rounded percent and the pending version', async () => {
        const { store } = await load();

        handlers['update-available']({ version: '1.2.3' });
        handlers['download-progress']({ percent: 42.7 });

        expect(store.getUpdateStatus()).toEqual({
            state: 'downloading',
            version: '1.2.3',
            percent: 43,
            message: null
        });
    });

    it('maps update-downloaded to downloaded state', async () => {
        const { store } = await load();

        handlers['update-downloaded']({ version: '1.2.3' });

        expect(store.getUpdateStatus()).toEqual({
            state: 'downloaded',
            version: '1.2.3',
            percent: 100,
            message: null
        });
    });

    it('maps update-not-available to up-to-date', async () => {
        const { store } = await load();

        handlers['update-not-available']();

        expect(store.getUpdateStatus().state).toBe('up-to-date');
    });

    it('sanitizes errors to a user-facing message, never the raw error', async () => {
        const { store } = await load();

        handlers['error'](new Error('net::ERR_INTERNET_DISCONNECTED https://token@host/feed'));

        const status = store.getUpdateStatus();

        expect(status.state).toBe('error');
        expect(status.message).toBe(
            'Could not reach the update server. Check your connection and try again.'
        );
        expect(status.message).not.toContain('token');
        expect(status.message).not.toContain('net::');
    });

    it('does not start a second check while busy', async () => {
        const { updater } = await load();

        handlers['checking-for-update']();

        await updater.checkForUpdates();

        expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    });

    it('runs a check when idle', async () => {
        const { updater } = await load();

        await updater.checkForUpdates();

        expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    });

    it('resolves to an error state when the check throws, never rejecting', async () => {
        const { updater, store } = await load();

        autoUpdater.checkForUpdates.mockRejectedValueOnce(new Error('boom'));

        await expect(updater.checkForUpdates()).resolves.toBeDefined();
        expect(store.getUpdateStatus().state).toBe('error');
    });

    it('only installs once an update is downloaded', async () => {
        const { updater } = await load();

        updater.quitAndInstall();
        expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();

        handlers['update-downloaded']({ version: '1.2.3' });
        updater.quitAndInstall();
        expect(autoUpdater.quitAndInstall).toHaveBeenCalledTimes(1);
    });
});
