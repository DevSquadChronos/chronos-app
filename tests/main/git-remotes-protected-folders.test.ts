import { beforeEach, describe, expect, it, vi } from 'vitest';

const readdir = vi.fn();

vi.mock('node:fs/promises', () => ({
    readdir: (...args: unknown[]) => readdir(...args)
}));

const HOME = '/Users/ana';

function errno(code: string): NodeJS.ErrnoException {
    return Object.assign(new Error(code), { code });
}

function denyFolders(...names: string[]): void {
    readdir.mockImplementation(async (path: string) => {
        if (names.some((name) => path === `${HOME}/${name}`)) {
            throw errno('EPERM');
        }

        return [];
    });
}

async function load() {
    vi.resetModules();

    return import('@/main/services/git-remotes/protected-folders');
}

describe('protected folders', () => {
    beforeEach(() => {
        readdir.mockReset().mockResolvedValue([]);
    });

    it('marks EPERM folders as unmonitored in a fixed order', async () => {
        denyFolders('Downloads', 'Documents');
        const folders = await load();

        await folders.probeProtectedFolders(HOME);

        expect(folders.getUnmonitoredFolders()).toEqual(['documents', 'downloads']);
        expect(folders.deniedFolderPaths(HOME)).toEqual([`${HOME}/Documents`, `${HOME}/Downloads`]);
    });

    it('treats a missing folder or another error as not denied', async () => {
        readdir.mockRejectedValueOnce(errno('ENOENT')).mockRejectedValueOnce(errno('EACCES'));
        const folders = await load();

        await folders.probeProtectedFolders(HOME);

        expect(folders.getUnmonitoredFolders()).toEqual([]);
    });

    it('notifies listeners only when the set changes', async () => {
        denyFolders('Desktop');
        const folders = await load();
        const listener = vi.fn();

        folders.onUnmonitoredFoldersChanged(listener);
        await folders.probeProtectedFolders(HOME);
        await folders.probeProtectedFolders(HOME);

        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener).toHaveBeenCalledWith(['desktop']);
    });

    it('adds the containing folder when a config read is denied', async () => {
        const folders = await load();
        const listener = vi.fn();

        folders.onUnmonitoredFoldersChanged(listener);
        folders.noteReadDenied(HOME, `${HOME}/Documents/work/app/.git/config`);
        folders.noteReadDenied(HOME, `${HOME}/Projects/app/.git/config`);

        expect(folders.getUnmonitoredFolders()).toEqual(['documents']);
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('returns folders that became readable on re-probe and removes them', async () => {
        denyFolders('Documents', 'Desktop');
        const folders = await load();

        await folders.probeProtectedFolders(HOME);
        denyFolders('Desktop');

        await expect(folders.reprobeDenied(HOME)).resolves.toEqual([`${HOME}/Documents`]);
        expect(folders.getUnmonitoredFolders()).toEqual(['desktop']);
    });

    it('re-probes only denied folders', async () => {
        denyFolders('Desktop');
        const folders = await load();

        await folders.probeProtectedFolders(HOME);
        readdir.mockClear();
        await folders.reprobeDenied(HOME);

        expect(readdir.mock.calls.map(([path]) => path)).toEqual([`${HOME}/Desktop`]);
    });

    it('clears and notifies on reset', async () => {
        denyFolders('Desktop');
        const folders = await load();
        const listener = vi.fn();

        await folders.probeProtectedFolders(HOME);
        folders.onUnmonitoredFoldersChanged(listener);
        folders.resetProtectedFolders();

        expect(folders.getUnmonitoredFolders()).toEqual([]);
        expect(listener).toHaveBeenCalledWith([]);
    });
});
