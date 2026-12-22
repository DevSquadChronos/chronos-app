import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DIR = '/tmp/chronos-app-test-effective-timezone';
const FILE = join(DIR, 'timezone.json');

vi.mock('electron', () => ({ app: { getPath: () => DIR } }));

async function load() {
    const store = await import('@/main/services/effective-timezone');
    const helpers = await import('@/helpers/timezone');

    return { store, helpers };
}

beforeEach(() => {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    vi.resetModules();
});

afterEach(() => rmSync(DIR, { recursive: true, force: true }));

describe('effective timezone store', () => {
    it('starts on the computer timezone with nothing cached', async () => {
        const { store, helpers } = await load();

        store.loadEffectiveTimezone();

        expect(store.getEffectiveTimezone()).toBeNull();
        expect(helpers.activeTimeZone()).toBe(helpers.systemTimeZone());
    });

    it('applies a timezone to the helpers and caches it on disk', async () => {
        const { store, helpers } = await load();

        store.applyEffectiveTimezone('Asia/Tokyo');

        expect(store.getEffectiveTimezone()).toBe('Asia/Tokyo');
        expect(helpers.activeTimeZone()).toBe('Asia/Tokyo');
        expect(JSON.parse(readFileSync(FILE, 'utf8'))).toEqual({ timezone: 'Asia/Tokyo' });
    });

    it('reuses the last known timezone on the next launch', async () => {
        writeFileSync(FILE, JSON.stringify({ timezone: 'America/Sao_Paulo' }));
        const { store, helpers } = await load();

        store.loadEffectiveTimezone();

        expect(store.getEffectiveTimezone()).toBe('America/Sao_Paulo');
        expect(helpers.activeTimeZone()).toBe('America/Sao_Paulo');
    });

    it.each([
        ['garbage', 'not json'],
        ['a missing key', '{}'],
        ['an unknown timezone', JSON.stringify({ timezone: 'Mars/Olympus' })],
        ['a non-string timezone', JSON.stringify({ timezone: 4 })]
    ])('ignores a cache with %s', async (_label, content) => {
        writeFileSync(FILE, content);
        const { store } = await load();

        store.loadEffectiveTimezone();

        expect(store.getEffectiveTimezone()).toBeNull();
    });

    it('ignores an invalid timezone given to apply', async () => {
        const { store } = await load();

        store.applyEffectiveTimezone('Asia/Tokyo');
        store.applyEffectiveTimezone('Mars/Olympus');

        expect(store.getEffectiveTimezone()).toBe('Asia/Tokyo');
    });

    it('tells the listener only when the timezone really changes', async () => {
        const { store } = await load();
        const listener = vi.fn();

        store.setEffectiveTimezoneListener(listener);
        store.applyEffectiveTimezone('Asia/Tokyo');
        store.applyEffectiveTimezone('Asia/Tokyo');
        store.applyEffectiveTimezone('America/Sao_Paulo');

        expect(listener.mock.calls).toEqual([['Asia/Tokyo'], ['America/Sao_Paulo']]);
    });

    it('does not tell the listener about the first value read from the cache', async () => {
        writeFileSync(FILE, JSON.stringify({ timezone: 'Asia/Tokyo' }));
        const { store } = await load();
        const listener = vi.fn();

        store.setEffectiveTimezoneListener(listener);
        store.loadEffectiveTimezone();

        expect(listener).not.toHaveBeenCalled();
    });

    it('forgets the timezone at sign-out and tells the listener', async () => {
        const { store, helpers } = await load();
        const listener = vi.fn();

        store.applyEffectiveTimezone('Asia/Tokyo');
        store.setEffectiveTimezoneListener(listener);
        store.clearEffectiveTimezone();

        expect(store.getEffectiveTimezone()).toBeNull();
        expect(helpers.activeTimeZone()).toBe(helpers.systemTimeZone());
        expect(existsSync(FILE)).toBe(false);
        expect(listener).toHaveBeenCalledWith(null);
    });

    it('treats a null timezone as a return to the computer timezone', async () => {
        const { store, helpers } = await load();
        const listener = vi.fn();

        store.applyEffectiveTimezone('Asia/Tokyo');
        store.setEffectiveTimezoneListener(listener);
        store.applyEffectiveTimezone(null);

        expect(store.getEffectiveTimezone()).toBeNull();
        expect(helpers.activeTimeZone()).toBe(helpers.systemTimeZone());
        expect(existsSync(FILE)).toBe(false);
        expect(listener).toHaveBeenCalledWith(null);
    });

    it('does not notify when sign-out finds nothing to forget', async () => {
        const { store } = await load();
        const listener = vi.fn();

        store.setEffectiveTimezoneListener(listener);
        store.clearEffectiveTimezone();

        expect(listener).not.toHaveBeenCalled();
    });
});
