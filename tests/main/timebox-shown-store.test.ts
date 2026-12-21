import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DIR = '/tmp/chronos-app-test-timebox-shown-store';
const FILE = join(DIR, 'timebox-notifications.json');
const DAY_MS = 86_400_000;

vi.mock('electron', () => ({ app: { getPath: () => DIR } }));

async function loadStore() {
    return import('@/main/services/timebox/shown-store');
}

const key = {
    organizationSlug: 'atlas',
    taskId: 42,
    kind: 'limit' as const,
    period: '2026-10-27',
    fingerprint: '5400|today|notify|true'
};

beforeEach(() => {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    vi.resetModules();
});

afterEach(() => rmSync(DIR, { recursive: true, force: true }));

describe('timebox shown store', () => {
    it('records a moment as shown and not yet reported', async () => {
        const store = await loadStore();

        expect(store.hasShown(key)).toBe(false);
        store.recordShown(key, 1000);

        expect(store.hasShown(key)).toBe(true);
        expect(store.listUnreported()).toEqual([{ ...key, reported: false, shownAt: 1000 }]);
    });

    it('persists across reloads', async () => {
        (await loadStore()).recordShown(key, 1000);

        vi.resetModules();

        expect((await loadStore()).hasShown(key)).toBe(true);
    });

    it('treats another period, kind, task or fingerprint as not shown', async () => {
        const store = await loadStore();
        store.recordShown(key, 1000);

        expect(store.hasShown({ ...key, period: '2026-10-28' })).toBe(false);
        expect(store.hasShown({ ...key, kind: 'warning' })).toBe(false);
        expect(store.hasShown({ ...key, taskId: 7 })).toBe(false);
        expect(store.hasShown({ ...key, fingerprint: '7200|today|notify|true' })).toBe(false);
    });

    it('records the same moment once', async () => {
        const store = await loadStore();

        store.recordShown(key, 1000);
        store.recordShown(key, 2000);

        expect(store.listUnreported()).toHaveLength(1);
    });

    it('marks a moment reported', async () => {
        const store = await loadStore();
        store.recordShown(key, 1000);

        store.markReported(key);

        expect(store.listUnreported()).toEqual([]);
        expect(store.hasShown(key)).toBe(true);
    });

    it('clears the moments of one task only', async () => {
        const store = await loadStore();
        store.recordShown(key, 1000);
        store.recordShown({ ...key, taskId: 7 }, 1000);

        store.clearForTask('atlas', 42);

        expect(store.hasShown(key)).toBe(false);
        expect(store.hasShown({ ...key, taskId: 7 })).toBe(true);
    });

    it('prunes reported moments older than a week on write', async () => {
        const store = await loadStore();
        const now = 10 * DAY_MS;
        store.recordShown(key, now - 8 * DAY_MS);
        store.markReported(key);
        store.recordShown({ ...key, kind: 'warning' }, now - 8 * DAY_MS);

        store.recordShown({ ...key, taskId: 7 }, now);

        expect(store.hasShown(key)).toBe(false);
        expect(store.hasShown({ ...key, kind: 'warning' })).toBe(true);
    });

    it('deletes the file', async () => {
        const store = await loadStore();
        store.recordShown(key, 1000);

        store.deleteStore();

        expect(existsSync(FILE)).toBe(false);
        expect(store.hasShown(key)).toBe(false);
    });

    it.each([
        ['corrupt JSON', '{nope'],
        ['a non-array', '{"a":1}'],
        ['malformed entries', '[{"taskId":"x"}, 3]']
    ])('reads %s as empty', async (_label, content) => {
        writeFileSync(FILE, content);
        const store = await loadStore();

        expect(store.listUnreported()).toEqual([]);
        expect(store.hasShown(key)).toBe(false);
    });

    it('writes plain JSON with no task titles', async () => {
        const store = await loadStore();
        store.recordShown(key, 1000);

        expect(JSON.parse(readFileSync(FILE, 'utf8'))).toEqual([
            { ...key, reported: false, shownAt: 1000 }
        ]);
    });
});
