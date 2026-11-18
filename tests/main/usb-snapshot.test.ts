import {
    mkdirSync,
    mkdtempSync,
    realpathSync,
    rmSync,
    symlinkSync,
    chmodSync,
    writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scanVolume } from '@/main/services/usb/snapshot';

const readdirOverride = vi.hoisted(() => ({ entries: null as unknown[] | null }));

vi.mock('node:fs/promises', async (importOriginal) => {
    const actual = await importOriginal<typeof import('node:fs/promises')>();

    return {
        ...actual,
        readdir: (...args: Parameters<typeof actual.readdir>) =>
            readdirOverride.entries
                ? Promise.resolve(readdirOverride.entries)
                : actual.readdir(...args)
    };
});

function fakeFile(name: string) {
    return {
        name,
        isDirectory: () => false,
        isFile: () => true,
        isSymbolicLink: () => false
    };
}

let root: string;
let volume: string;

function write(relative: string, bytes = 1): void {
    const target = join(volume, relative);

    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, Buffer.alloc(bytes));
}

function scan(options: Partial<Parameters<typeof scanVolume>[1]> = {}) {
    return scanVolume(volume, { allowedRoot: `${root}/`, ...options });
}

describe('scanVolume', () => {
    let errorSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        root = realpathSync(mkdtempSync(join(tmpdir(), 'dtt-usb-')));
        volume = join(root, 'KINGSTON');
        mkdirSync(volume);
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        readdirOverride.entries = null;
    });

    afterEach(() => {
        chmodSync(root, 0o755);
        rmSync(root, { recursive: true, force: true });
        vi.restoreAllMocks();
    });

    it('lists level by level with relative parent paths and file sizes', async () => {
        write('Projects/Deep/notes.txt', 3);
        write('Projects/contract.pdf', 10);
        write('readme.md', 5);

        const snapshot = await scan();

        expect(snapshot.truncated).toBe(false);
        expect(snapshot.entries).toEqual([
            { parentPath: '/', name: 'Projects', isDirectory: true, sizeBytes: null },
            { parentPath: '/', name: 'readme.md', isDirectory: false, sizeBytes: 5 },
            { parentPath: '/Projects', name: 'Deep', isDirectory: true, sizeBytes: null },
            { parentPath: '/Projects', name: 'contract.pdf', isDirectory: false, sizeBytes: 10 },
            { parentPath: '/Projects/Deep', name: 'notes.txt', isDirectory: false, sizeBytes: 3 }
        ]);
    });

    it('lists symlinks without following them', async () => {
        mkdirSync(join(root, 'outside'));
        writeFileSync(join(root, 'outside', 'secret.txt'), 'x');
        symlinkSync(join(root, 'outside'), join(volume, 'link'));

        const snapshot = await scan();

        expect(snapshot.entries).toEqual([
            { parentPath: '/', name: 'link', isDirectory: false, sizeBytes: null }
        ]);
    });

    it('skips macOS metadata folders at the root but keeps other hidden files', async () => {
        write('.Spotlight-V100/store.db');
        write('.fseventsd/log');
        write('.Trashes/501/x');
        write('.TemporaryItems/t');
        write('.DocumentRevisions-V100/r');
        write('.hidden-plan.txt', 2);
        write('Docs/.Trashes', 1);

        const snapshot = await scan();

        expect(snapshot.entries.map((entry) => `${entry.parentPath}|${entry.name}`)).toEqual([
            '/|.hidden-plan.txt',
            '/|Docs',
            '/Docs|.Trashes'
        ]);
    });

    it('stops at the entry cap and flags the snapshot as truncated', async () => {
        for (let index = 0; index < 5; index += 1) {
            write(`f${index}.txt`);
        }

        const snapshot = await scan({ maxEntries: 3 });

        expect(snapshot.entries).toHaveLength(3);
        expect(snapshot.truncated).toBe(true);
    });

    it('is not truncated when the volume holds exactly the cap', async () => {
        for (let index = 0; index < 3; index += 1) {
            write(`f${index}.txt`);
        }

        const snapshot = await scan({ maxEntries: 3 });

        expect(snapshot.truncated).toBe(false);
    });

    it('stops and flags truncated when the time budget runs out', async () => {
        write('a/b/c.txt');

        const snapshot = await scan({ budgetMs: -1 });

        expect(snapshot.truncated).toBe(true);
    });

    it('stops when aborted and keeps what it gathered', async () => {
        write('a.txt');
        const controller = new AbortController();
        controller.abort();

        const snapshot = await scan({ signal: controller.signal });

        expect(snapshot.entries).toEqual([]);
        expect(snapshot.truncated).toBe(true);
    });

    it('skips an unreadable folder and logs only the error code', async () => {
        write('Locked/secret-name.txt');
        write('open.txt');
        chmodSync(join(volume, 'Locked'), 0o000);

        const snapshot = await scan();
        chmodSync(join(volume, 'Locked'), 0o755);

        expect(snapshot.entries.map((entry) => entry.name)).toEqual(['Locked', 'open.txt']);
        expect(JSON.stringify(errorSpy.mock.calls)).not.toContain('secret-name');
        expect(JSON.stringify(errorSpy.mock.calls)).not.toContain('Locked');
    });

    it('skips names longer than 255 bytes and flags the snapshot as truncated', async () => {
        readdirOverride.entries = [fakeFile('ok.txt'), fakeFile(`${'é'.repeat(128)}.txt`)];

        const snapshot = await scan();

        expect(snapshot.entries.map((entry) => entry.name)).toEqual(['ok.txt']);
        expect(snapshot.truncated).toBe(true);
    });

    it('refuses a path outside the allowed root', async () => {
        write('a.txt');

        const snapshot = await scanVolume(volume, { allowedRoot: '/Volumes/' });

        expect(snapshot).toEqual({ entries: [], truncated: false });
    });

    it('refuses the allowed root itself', async () => {
        const snapshot = await scanVolume(root, { allowedRoot: `${root}/` });

        expect(snapshot).toEqual({ entries: [], truncated: false });
    });
});
