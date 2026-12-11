import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const openExternal = vi.fn();
const getUnmonitoredFolders = vi.fn();
const onUnmonitoredFoldersChanged = vi.fn();
const emitGitRemotesStatusChanged = vi.fn();

vi.mock('electron', () => ({
    shell: { openExternal: (...args: unknown[]) => openExternal(...args) }
}));

vi.mock('@/main/services/git-remotes/protected-folders', () => ({
    getUnmonitoredFolders: (...args: unknown[]) => getUnmonitoredFolders(...args),
    onUnmonitoredFoldersChanged: (...args: unknown[]) => onUnmonitoredFoldersChanged(...args)
}));

vi.mock('@/main/ipc/git-remotes-events', () => ({
    emitGitRemotesStatusChanged: (...args: unknown[]) => emitGitRemotesStatusChanged(...args)
}));

type Handler = (event: unknown, ...args: unknown[]) => unknown;

const webContents = { id: 1 };
const mainWindow = { webContents, isDestroyed: () => false };
const PRIVACY_URL =
    'x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders';

async function register() {
    vi.resetModules();

    const handlers: Record<string, Handler> = {};
    const ipc = { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) };
    const { registerGitRemotesHandlers } = await import('@/main/ipc/git-remotes');

    registerGitRemotesHandlers(ipc as never, () => mainWindow as never);

    return handlers;
}

describe('git remotes IPC', () => {
    const originalPlatform = process.platform;

    beforeEach(() => {
        vi.clearAllMocks();
        openExternal.mockResolvedValue(undefined);
        getUnmonitoredFolders.mockReturnValue(['documents']);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        Object.defineProperty(process, 'platform', { value: 'darwin' });
    });

    afterEach(() => {
        Object.defineProperty(process, 'platform', { value: originalPlatform });
        vi.restoreAllMocks();
    });

    it('returns the unmonitored folders to the main window, ignoring any payload', async () => {
        const handlers = await register();

        expect(
            handlers['git-remotes:get-status']({ sender: webContents }, { inject: true })
        ).toEqual({ unmonitoredFolders: ['documents'] });
    });

    it('returns nothing to another sender', async () => {
        const handlers = await register();

        expect(handlers['git-remotes:get-status']({ sender: { id: 2 } })).toEqual({
            unmonitoredFolders: []
        });
    });

    it('opens only the constant privacy settings url', async () => {
        const handlers = await register();

        await handlers['git-remotes:open-privacy-settings'](
            { sender: webContents },
            'https://evil.example'
        );

        expect(openExternal).toHaveBeenCalledTimes(1);
        expect(openExternal).toHaveBeenCalledWith(PRIVACY_URL);
    });

    it('refuses another sender', async () => {
        const handlers = await register();

        await expect(
            handlers['git-remotes:open-privacy-settings']({ sender: { id: 2 } })
        ).rejects.toThrow('Not allowed');
        expect(openExternal).not.toHaveBeenCalled();
    });

    it('rejects with a clear message when System Settings cannot open', async () => {
        openExternal.mockRejectedValue(new Error('boom'));
        const handlers = await register();

        await expect(
            handlers['git-remotes:open-privacy-settings']({ sender: webContents })
        ).rejects.toThrow('Could not open System Settings');
    });

    it('does nothing outside macOS', async () => {
        Object.defineProperty(process, 'platform', { value: 'linux' });
        const handlers = await register();

        await handlers['git-remotes:open-privacy-settings']({ sender: webContents });

        expect(openExternal).not.toHaveBeenCalled();
    });

    it('pushes folder changes to the main window', async () => {
        await register();

        const listener = onUnmonitoredFoldersChanged.mock.calls[0][0] as (f: string[]) => void;
        listener(['desktop']);

        expect(emitGitRemotesStatusChanged).toHaveBeenCalledWith(mainWindow, {
            unmonitoredFolders: ['desktop']
        });
    });
});
