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

const quit = vi.fn();
const app = {
    quit,
    isPackaged: true,
    getPath: () => '/Users/me/Library/Application Support/chronos'
};
const openExternal = vi.fn();
const STAGED = { version: '1.2.3', sha512: 'emlwLXNoYQ==', zip: '/stage/Chronos-1.2.3.zip' };
const installMacUpdate = vi.fn<[], Promise<void>>().mockResolvedValue(undefined);
const downloadMacUpdate = vi.fn<[], Promise<typeof STAGED>>().mockResolvedValue(STAGED);
const applyMacUpdate = vi.fn<[], Promise<void>>().mockResolvedValue(undefined);
const clearStagedUpdates = vi.fn<[], Promise<void>>().mockResolvedValue(undefined);

vi.mock('electron-updater', () => ({ autoUpdater }));
vi.mock('electron', () => ({ app, shell: { openExternal } }));
vi.mock('@/main/services/updates/mac-install', () => ({
    installMacUpdate: (...args: unknown[]) => installMacUpdate(...(args as [])),
    downloadMacUpdate: (...args: unknown[]) => downloadMacUpdate(...(args as [])),
    applyMacUpdate: (...args: unknown[]) => applyMacUpdate(...(args as [])),
    clearStagedUpdates: (...args: unknown[]) => clearStagedUpdates(...(args as [])),
    appBundlePath: () => '/Applications/Chronos.app'
}));

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

async function load(options?: { macSelfInstall?: boolean }) {
    const updater = await import('@/main/services/updates/updater');
    const store = await import('@/main/services/updates/store');

    updater.initUpdater(options);

    return { updater, store };
}

beforeEach(() => {
    vi.resetModules();

    for (const key of Object.keys(handlers)) {
        delete handlers[key];
    }

    autoUpdater.checkForUpdates.mockClear().mockResolvedValue(undefined);
    autoUpdater.quitAndInstall.mockClear();
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    quit.mockClear();
    app.isPackaged = true;
    openExternal.mockClear();
    installMacUpdate.mockClear().mockResolvedValue(undefined);
    downloadMacUpdate.mockReset().mockResolvedValue(STAGED);
    applyMacUpdate.mockClear().mockResolvedValue(undefined);
    clearStagedUpdates.mockClear().mockResolvedValue(undefined);
});

describe('updates/updater (electron-updater install path)', () => {
    it('downloads in the background without auto-install', async () => {
        await load({ macSelfInstall: false });

        expect(autoUpdater.autoDownload).toBe(true);
        expect(autoUpdater.autoInstallOnAppQuit).toBe(false);
    });

    it('maps update-available to available state with version', async () => {
        const { store } = await load({ macSelfInstall: false });

        handlers['update-available']({ version: '1.2.3' });

        expect(store.getUpdateStatus()).toEqual({
            state: 'available',
            version: '1.2.3',
            percent: null,
            message: null
        });
    });

    it('maps download-progress to downloading with rounded percent and the pending version', async () => {
        const { store } = await load({ macSelfInstall: false });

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
        const { store } = await load({ macSelfInstall: false });

        handlers['update-downloaded']({ version: '1.2.3' });

        expect(store.getUpdateStatus()).toEqual({
            state: 'downloaded',
            version: '1.2.3',
            percent: 100,
            message: null
        });
    });

    it('maps update-not-available to up-to-date', async () => {
        const { store } = await load({ macSelfInstall: false });

        handlers['update-not-available']();

        expect(store.getUpdateStatus().state).toBe('up-to-date');
    });

    it('sanitizes errors to a user-facing message, never the raw error', async () => {
        const { store } = await load({ macSelfInstall: false });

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
        const { updater } = await load({ macSelfInstall: false });

        handlers['checking-for-update']();

        await updater.checkForUpdates();

        expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    });

    it('runs a check when idle', async () => {
        const { updater } = await load({ macSelfInstall: false });

        await updater.checkForUpdates();

        expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    });

    it('explains that updates need the installed app instead of silently doing nothing in dev', async () => {
        app.isPackaged = false;

        const { updater, store } = await load({ macSelfInstall: false });

        await updater.checkForUpdates();

        expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
        expect(store.getUpdateStatus()).toEqual({
            state: 'error',
            version: null,
            percent: null,
            message: 'Updates are only available in the installed app.'
        });
    });

    it('resolves to an error state when the check throws, never rejecting', async () => {
        const { updater, store } = await load({ macSelfInstall: false });

        autoUpdater.checkForUpdates.mockRejectedValueOnce(new Error('boom'));

        await expect(updater.checkForUpdates()).resolves.toBeDefined();
        expect(store.getUpdateStatus().state).toBe('error');
    });

    it('checks shortly after startup and then hourly, never installing on its own', async () => {
        vi.useFakeTimers();

        try {
            const { updater } = await load({ macSelfInstall: false });

            updater.startUpdateScheduler();

            await vi.advanceTimersByTimeAsync(9_999);
            expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(1);
            expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);

            await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
            expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(2);

            updater.stopUpdateScheduler();
            await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
            expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(2);
            expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('only installs once an update is downloaded, and never self-installs', async () => {
        const { updater } = await load({ macSelfInstall: false });

        updater.quitAndInstall();
        expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();

        handlers['update-downloaded']({ version: '1.2.3' });
        updater.quitAndInstall();
        expect(autoUpdater.quitAndInstall).toHaveBeenCalledTimes(1);
        expect(installMacUpdate).not.toHaveBeenCalled();
    });
});

describe('updates/updater (macOS self-install path)', () => {
    const available = (): void =>
        handlers['update-available']({
            version: '1.2.3',
            files: [{ url: 'Chronos-1.2.3-universal-mac.zip', sha512: 'emlwLXNoYQ==' }]
        });
    const INSTALL_FAILED =
        'Could not install the update. The download page has been opened so you can install it manually.';

    it('never lets electron-updater download or install on quit', async () => {
        await load({ macSelfInstall: true });

        expect(autoUpdater.autoDownload).toBe(false);
        expect(autoUpdater.autoInstallOnAppQuit).toBe(false);
    });

    it('clears what an earlier run staged when it starts', async () => {
        await load({ macSelfInstall: true });

        expect(clearStagedUpdates).toHaveBeenCalledTimes(1);
    });

    it('downloads a found release in the background and reports it ready', async () => {
        const { store } = await load({ macSelfInstall: true });

        available();
        await flush();

        expect(downloadMacUpdate).toHaveBeenCalledTimes(1);

        const [opts] = downloadMacUpdate.mock.calls[0] as unknown as [
            { downloadUrl: string; version: string; sha512: string }
        ];

        expect(opts.version).toBe('1.2.3');
        expect(opts.sha512).toBe('emlwLXNoYQ==');
        expect(opts.downloadUrl).toContain('Chronos-1.2.3-universal-mac.zip');
        expect(opts.downloadUrl).toContain('/releases/download/v1.2.3/');
        expect(opts.downloadUrl.startsWith('https://github.com/DevSquadChronos/chronos-app/')).toBe(
            true
        );
        expect(store.getUpdateStatus()).toEqual({
            state: 'downloaded',
            version: '1.2.3',
            percent: 100,
            message: null
        });
        expect(applyMacUpdate).not.toHaveBeenCalled();
        expect(quit).not.toHaveBeenCalled();
    });

    it('reports background download progress', async () => {
        downloadMacUpdate.mockImplementation(((
            _release: unknown,
            _tools: unknown,
            onProgress: (percent: number) => void
        ) => {
            onProgress(40);
            onProgress(100);

            return new Promise(() => {});
        }) as never);

        const { store } = await load({ macSelfInstall: true });

        available();
        await flush();

        // A finished download still has its hash checked: 100 is kept for installing.
        expect(store.getUpdateStatus()).toEqual({
            state: 'downloading',
            version: '1.2.3',
            percent: 99,
            message: null
        });
    });

    it('applies the staged download on click, without downloading again', async () => {
        const { updater } = await load({ macSelfInstall: true });

        available();
        await flush();
        updater.quitAndInstall();
        await flush();

        expect(applyMacUpdate).toHaveBeenCalledTimes(1);
        expect((applyMacUpdate.mock.calls[0] as unknown as [typeof STAGED])[0]).toEqual(STAGED);
        expect(downloadMacUpdate).toHaveBeenCalledTimes(1);
        expect(installMacUpdate).not.toHaveBeenCalled();
        expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();
    });

    it('does not download the same release twice when a later check finds it again', async () => {
        const { store } = await load({ macSelfInstall: true });

        available();
        await flush();
        handlers['checking-for-update']();
        available();
        await flush();

        expect(downloadMacUpdate).toHaveBeenCalledTimes(1);
        expect(store.getUpdateStatus().state).toBe('downloaded');
    });

    it('falls back to Download & install when the background download fails', async () => {
        downloadMacUpdate.mockRejectedValueOnce(new Error('net::ERR_CONNECTION_RESET'));

        const { updater, store } = await load({ macSelfInstall: true });

        available();
        await flush();

        expect(store.getUpdateStatus()).toEqual({
            state: 'available',
            version: '1.2.3',
            percent: null,
            message: null
        });
        expect(openExternal).not.toHaveBeenCalled();

        updater.quitAndInstall();
        await flush();

        expect(installMacUpdate).toHaveBeenCalledTimes(1);
        expect(applyMacUpdate).not.toHaveBeenCalled();
    });

    it('does not install when no update has been found', async () => {
        const { updater } = await load({ macSelfInstall: true });

        updater.quitAndInstall();
        await flush();

        expect(applyMacUpdate).not.toHaveBeenCalled();
        expect(installMacUpdate).not.toHaveBeenCalled();
    });

    it('falls back to the release page, as an install failure, when applying fails', async () => {
        applyMacUpdate.mockRejectedValueOnce(new Error('/Applications is not writable.'));

        const { updater, store } = await load({ macSelfInstall: true });

        available();
        await flush();
        updater.quitAndInstall();
        await flush();

        const status = store.getUpdateStatus();

        expect(status.state).toBe('error');
        expect(status.message).toBe(INSTALL_FAILED);
        expect(status.message).not.toContain('/Applications');
        expect(openExternal).toHaveBeenCalledTimes(1);
        expect((openExternal.mock.calls[0] as unknown as [string])[0]).toContain(
            '/releases/tag/v1.2.3'
        );
    });

    it('falls back to the release page when the click-time install fails too', async () => {
        downloadMacUpdate.mockRejectedValueOnce(new Error('offline'));
        installMacUpdate.mockRejectedValueOnce(new Error('ditto blew up'));

        const { updater, store } = await load({ macSelfInstall: true });

        available();
        await flush();
        updater.quitAndInstall();
        await flush();

        expect(store.getUpdateStatus().message).toBe(INSTALL_FAILED);
        expect(openExternal).toHaveBeenCalledTimes(1);
    });

    it('never self-installs a release whose zip has no sha512 to check against', async () => {
        const { updater, store } = await load({ macSelfInstall: true });

        handlers['update-available']({
            version: '1.2.3',
            files: [{ url: 'Chronos-1.2.3-universal-mac.zip' }]
        });
        await flush();

        expect(downloadMacUpdate).not.toHaveBeenCalled();
        expect(store.getUpdateStatus().state).toBe('available');

        updater.quitAndInstall();
        await flush();

        expect(installMacUpdate).not.toHaveBeenCalled();
        expect(store.getUpdateStatus().state).toBe('error');
        expect(openExternal).toHaveBeenCalledTimes(1);
    });

    it('errors and opens the release page when the release has no zip at all', async () => {
        const { updater, store } = await load({ macSelfInstall: true });

        handlers['update-available']({ version: '1.2.3', files: [] });
        updater.quitAndInstall();
        await flush();

        expect(downloadMacUpdate).not.toHaveBeenCalled();
        expect(store.getUpdateStatus().state).toBe('error');
        expect(openExternal).toHaveBeenCalledTimes(1);
    });
});
