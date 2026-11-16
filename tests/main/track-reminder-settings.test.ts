import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = '/tmp/dtt-app-test-track-reminder';
const FILE = join(DIR, 'track-reminder.json');

const getPath = vi.fn(() => DIR);

vi.mock('electron', () => ({ app: { getPath: () => getPath() } }));

async function load() {
    return import('@/main/services/track-reminder/settings');
}

beforeEach(() => {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    getPath.mockClear();
    vi.resetModules();
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
    rmSync(DIR, { recursive: true, force: true });
});

describe('track reminder settings', () => {
    it('does not touch disk on import', async () => {
        await load();

        expect(getPath).not.toHaveBeenCalled();
        expect(existsSync(FILE)).toBe(false);
    });

    it('defaults to enabled without a file', async () => {
        const { isTrackReminderEnabled } = await load();

        expect(isTrackReminderEnabled()).toBe(true);
    });

    it('reads a stored value', async () => {
        writeFileSync(FILE, JSON.stringify({ enabled: false }));
        const { isTrackReminderEnabled } = await load();

        expect(isTrackReminderEnabled()).toBe(false);
    });

    it('ignores extra keys', async () => {
        writeFileSync(FILE, JSON.stringify({ enabled: false, other: 1 }));
        const { isTrackReminderEnabled } = await load();

        expect(isTrackReminderEnabled()).toBe(false);
    });

    it.each([
        ['corrupt JSON', '{not json'],
        ['wrong type', JSON.stringify({ enabled: 'no' })],
        ['missing key', JSON.stringify({})],
        ['not an object', 'null'],
        ['empty file', '']
    ])('falls back to enabled on %s', async (_name, content) => {
        writeFileSync(FILE, content);
        const { isTrackReminderEnabled } = await load();

        expect(isTrackReminderEnabled()).toBe(true);
    });

    it('persists a change across a module reload', async () => {
        const first = await load();
        first.setTrackReminderEnabled(false);

        expect(readFileSync(FILE, 'utf8')).toBe('{"enabled":false}');

        vi.resetModules();
        const second = await load();

        expect(second.isTrackReminderEnabled()).toBe(false);
    });

    it('does nothing when the value is unchanged', async () => {
        const { setTrackReminderEnabled, onTrackReminderEnabledChange } = await load();
        const listener = vi.fn();
        onTrackReminderEnabledChange(listener);

        setTrackReminderEnabled(true);

        expect(existsSync(FILE)).toBe(false);
        expect(listener).not.toHaveBeenCalled();
    });

    it('notifies listeners once per change and stops after unsubscribe', async () => {
        const { setTrackReminderEnabled, onTrackReminderEnabledChange } = await load();
        const listener = vi.fn();
        const unsubscribe = onTrackReminderEnabledChange(listener);

        setTrackReminderEnabled(false);
        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener).toHaveBeenCalledWith(false);

        unsubscribe();
        setTrackReminderEnabled(true);

        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('isolates a throwing listener from the next one', async () => {
        const { setTrackReminderEnabled, onTrackReminderEnabledChange } = await load();
        const next = vi.fn();
        onTrackReminderEnabledChange(() => {
            throw new Error('boom');
        });
        onTrackReminderEnabledChange(next);

        expect(() => setTrackReminderEnabled(false)).not.toThrow();
        expect(next).toHaveBeenCalledWith(false);
    });

    it('throws on write failure and leaves value and listeners untouched', async () => {
        const { isTrackReminderEnabled, setTrackReminderEnabled, onTrackReminderEnabledChange } =
            await load();
        const listener = vi.fn();
        onTrackReminderEnabledChange(listener);
        rmSync(DIR, { recursive: true, force: true });

        expect(() => setTrackReminderEnabled(false)).toThrow();
        expect(isTrackReminderEnabled()).toBe(true);
        expect(listener).not.toHaveBeenCalled();
    });

    it('keeps the stored value when the write fails', async () => {
        writeFileSync(FILE, JSON.stringify({ enabled: false }));
        mkdirSync(`${FILE}.tmp`);
        const { setTrackReminderEnabled } = await load();

        expect(() => setTrackReminderEnabled(true)).toThrow();
        expect(readFileSync(FILE, 'utf8')).toBe('{"enabled":false}');
    });

    it('leaves no temp file after a write', async () => {
        const { setTrackReminderEnabled } = await load();

        setTrackReminderEnabled(false);

        expect(existsSync(`${FILE}.tmp`)).toBe(false);
    });
});
