import type { Dirent } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    appBundlePath,
    applyMacUpdate,
    bundleInside,
    clearStagedUpdates,
    downloadMacUpdate,
    installMacUpdate,
    swapScript
} from '@/main/services/updates/mac-install';
import type { Tools } from '@/main/services/updates/mac-install';

const BUNDLE = '/Applications/Chronos.app';
const EXEC = `${BUNDLE}/Contents/MacOS/Chronos`;
const SHA = 'c2hhNTEyLW9mLXRoZS16aXA=';

function dir(name: string): Dirent {
    return { name, isDirectory: () => true } as unknown as Dirent;
}

function file(name: string): Dirent {
    return { name, isDirectory: () => false } as unknown as Dirent;
}

function tools(overrides: Partial<Tools> = {}): Tools {
    return {
        execPath: EXEC,
        pid: 4321,
        stageDir: '/tmp',
        download: vi.fn<Tools['download']>().mockResolvedValue(undefined),
        sha512: vi.fn<Tools['sha512']>().mockResolvedValue(SHA),
        removeDir: vi.fn<Tools['removeDir']>().mockResolvedValue(undefined),
        unzip: vi.fn<Tools['unzip']>().mockResolvedValue(undefined),
        readDir: vi.fn<Tools['readDir']>().mockResolvedValue([dir('Chronos.app')]),
        writable: vi.fn<Tools['writable']>().mockResolvedValue(true),
        writeScript: vi.fn<Tools['writeScript']>().mockResolvedValue(undefined),
        spawnDetached: vi.fn(),
        quit: vi.fn(),
        ...overrides
    };
}

describe('mac-install pure helpers', () => {
    it('finds the .app bundle from the executable path', () => {
        expect(appBundlePath(EXEC)).toBe(BUNDLE);
    });

    it('returns null outside a bundle', () => {
        expect(appBundlePath('/usr/local/bin/node')).toBeNull();
    });

    it('finds the single .app inside an unpacked archive', () => {
        expect(bundleInside([file('readme.txt'), dir('Chronos.app')])).toBe('Chronos.app');
        expect(bundleInside([file('readme.txt')])).toBeNull();
    });

    it('refuses to build a swap for a non-bundle target', () => {
        expect(() => swapScript({ bundle: '/tmp/x', staged: '/tmp/y.app', pid: 1 })).toThrow(
            'not an .app bundle'
        );
    });

    it('builds a swap that waits, backs up, swaps, clears quarantine and relaunches', () => {
        const script = swapScript({ bundle: BUNDLE, staged: '/tmp/Chronos.app', pid: 99 });

        expect(script).toContain('kill -0 99');
        expect(script).toContain(`'${BUNDLE}.old'`);
        expect(script).toContain('xattr -dr com.apple.quarantine');
        expect(script).toContain(`open -n '${BUNDLE}'`);
    });
});

describe('installMacUpdate', () => {
    beforeEach(() => vi.clearAllMocks());

    it('downloads, unpacks, stages a swap script and quits', async () => {
        const t = tools();

        await installMacUpdate(
            { downloadUrl: 'https://host/Chronos.zip', version: '2.0.0', sha512: SHA },
            t
        );

        expect(t.download).toHaveBeenCalledWith(
            'https://host/Chronos.zip',
            '/tmp/Chronos-2.0.0.zip',
            undefined
        );
        expect(t.unzip).toHaveBeenCalledWith('/tmp/Chronos-2.0.0.zip', '/tmp/Chronos-2.0.0');
        expect(t.writeScript).toHaveBeenCalledWith(
            '/tmp/chronos-swap-2.0.0.sh',
            expect.stringContaining(`open -n '${BUNDLE}'`)
        );
        expect(t.spawnDetached).toHaveBeenCalledWith('/tmp/chronos-swap-2.0.0.sh');
        expect(t.quit).toHaveBeenCalledTimes(1);
    });

    it('forwards the progress callback to the download', async () => {
        const onProgress = vi.fn();
        const t = tools({
            download: vi.fn<Tools['download']>().mockImplementation(async (_u, _f, cb) => cb?.(55))
        });

        await installMacUpdate(
            { downloadUrl: 'https://host/Chronos.zip', version: '2.0.0', sha512: SHA },
            t,
            onProgress
        );

        expect(onProgress).toHaveBeenCalledWith(55);
    });

    it('throws (and never quits) when not running from a bundle', async () => {
        const t = tools({ execPath: '/usr/local/bin/node' });

        await expect(
            installMacUpdate(
                { downloadUrl: 'https://host/x.zip', version: '2.0.0', sha512: SHA },
                t
            )
        ).rejects.toThrow('not running from an .app bundle');
        expect(t.quit).not.toHaveBeenCalled();
    });

    it('throws when the install location is not writable', async () => {
        const t = tools({ writable: vi.fn<Tools['writable']>().mockResolvedValue(false) });

        await expect(
            installMacUpdate(
                { downloadUrl: 'https://host/x.zip', version: '2.0.0', sha512: SHA },
                t
            )
        ).rejects.toThrow('not writable');
        expect(t.download).not.toHaveBeenCalled();
    });

    it('throws when the archive holds no .app bundle', async () => {
        const t = tools({ readDir: vi.fn<Tools['readDir']>().mockResolvedValue([file('x.txt')]) });

        await expect(
            installMacUpdate(
                { downloadUrl: 'https://host/x.zip', version: '2.0.0', sha512: SHA },
                t
            )
        ).rejects.toThrow('no .app bundle');
        expect(t.spawnDetached).not.toHaveBeenCalled();
        expect(t.quit).not.toHaveBeenCalled();
    });

    it('checks the download against the release sha512 before unpacking it', async () => {
        const t = tools();

        await installMacUpdate(
            { downloadUrl: 'https://host/x.zip', version: '2.0.0', sha512: SHA },
            t
        );

        expect(t.sha512).toHaveBeenCalledWith('/tmp/Chronos-2.0.0.zip');
    });

    it('throws (and never unpacks or quits) when the download does not match the sha512', async () => {
        const t = tools({ sha512: vi.fn<Tools['sha512']>().mockResolvedValue('dGFtcGVyZWQ=') });

        await expect(
            installMacUpdate(
                { downloadUrl: 'https://host/x.zip', version: '2.0.0', sha512: SHA },
                t
            )
        ).rejects.toThrow('checksum');
        expect(t.unzip).not.toHaveBeenCalled();
        expect(t.spawnDetached).not.toHaveBeenCalled();
        expect(t.quit).not.toHaveBeenCalled();
    });

    it('clears what an earlier attempt unpacked before unpacking again', async () => {
        const t = tools();

        await installMacUpdate(
            { downloadUrl: 'https://host/x.zip', version: '2.0.0', sha512: SHA },
            t
        );

        expect(t.removeDir).toHaveBeenCalledWith('/tmp/Chronos-2.0.0');
        expect(vi.mocked(t.removeDir).mock.invocationCallOrder[0]).toBeLessThan(
            vi.mocked(t.unzip).mock.invocationCallOrder[0]
        );
    });
});

describe('downloadMacUpdate (background)', () => {
    beforeEach(() => vi.clearAllMocks());

    const release = { downloadUrl: 'https://host/x.zip', version: '2.0.0', sha512: SHA };

    it('downloads and checks the zip, then stops: nothing is unpacked or quit', async () => {
        const t = tools();

        const staged = await downloadMacUpdate(release, t);

        expect(staged).toEqual({ version: '2.0.0', sha512: SHA, zip: '/tmp/Chronos-2.0.0.zip' });
        expect(t.download).toHaveBeenCalledWith(
            'https://host/x.zip',
            '/tmp/Chronos-2.0.0.zip',
            undefined
        );
        expect(t.sha512).toHaveBeenCalledWith('/tmp/Chronos-2.0.0.zip');
        expect(t.unzip).not.toHaveBeenCalled();
        expect(t.spawnDetached).not.toHaveBeenCalled();
        expect(t.quit).not.toHaveBeenCalled();
    });

    it('downloads nothing when the app could never be replaced', async () => {
        const t = tools({ writable: vi.fn<Tools['writable']>().mockResolvedValue(false) });

        await expect(downloadMacUpdate(release, t)).rejects.toThrow('not writable');
        expect(t.download).not.toHaveBeenCalled();
    });

    it('rejects a download that does not match the sha512', async () => {
        const t = tools({ sha512: vi.fn<Tools['sha512']>().mockResolvedValue('dGFtcGVyZWQ=') });

        await expect(downloadMacUpdate(release, t)).rejects.toThrow('checksum');
    });
});

describe('applyMacUpdate (on click)', () => {
    beforeEach(() => vi.clearAllMocks());

    const staged = { version: '2.0.0', sha512: SHA, zip: '/tmp/Chronos-2.0.0.zip' };

    it('unpacks the staged zip, stages the swap and quits, without downloading again', async () => {
        const t = tools();

        await applyMacUpdate(staged, t);

        expect(t.download).not.toHaveBeenCalled();
        expect(t.unzip).toHaveBeenCalledWith('/tmp/Chronos-2.0.0.zip', '/tmp/Chronos-2.0.0');
        expect(t.spawnDetached).toHaveBeenCalledWith('/tmp/chronos-swap-2.0.0.sh');
        expect(t.quit).toHaveBeenCalledTimes(1);
    });

    it('checks the staged zip again, since it may have sat on disk for days', async () => {
        const t = tools({ sha512: vi.fn<Tools['sha512']>().mockResolvedValue('dGFtcGVyZWQ=') });

        await expect(applyMacUpdate(staged, t)).rejects.toThrow('checksum');
        expect(t.unzip).not.toHaveBeenCalled();
        expect(t.quit).not.toHaveBeenCalled();
    });
});

describe('clearStagedUpdates', () => {
    it('removes the whole staging dir', async () => {
        const t = tools();

        await clearStagedUpdates(t);

        expect(t.removeDir).toHaveBeenCalledWith('/tmp');
    });
});
