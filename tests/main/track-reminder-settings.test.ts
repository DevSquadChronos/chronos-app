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

const DEFAULTS = { enabled: true, firstReminderMinutes: 2 };

describe('track reminder settings', () => {
    it('does not touch disk on import', async () => {
        await load();

        expect(getPath).not.toHaveBeenCalled();
        expect(existsSync(FILE)).toBe(false);
    });

    it('defaults to enabled and 2 minutes without a file', async () => {
        const { getTrackReminderSettings, isTrackReminderEnabled } = await load();

        expect(getTrackReminderSettings()).toEqual(DEFAULTS);
        expect(isTrackReminderEnabled()).toBe(true);
    });

    it('reads stored values', async () => {
        writeFileSync(FILE, JSON.stringify({ enabled: false, firstReminderMinutes: 15 }));
        const { getTrackReminderSettings } = await load();

        expect(getTrackReminderSettings()).toEqual({ enabled: false, firstReminderMinutes: 15 });
    });

    it('reads an old file with only enabled', async () => {
        writeFileSync(FILE, JSON.stringify({ enabled: false }));
        const { getTrackReminderSettings } = await load();

        expect(getTrackReminderSettings()).toEqual({ enabled: false, firstReminderMinutes: 2 });
    });

    it('ignores extra keys', async () => {
        writeFileSync(FILE, JSON.stringify({ enabled: false, other: 1 }));
        const { isTrackReminderEnabled } = await load();

        expect(isTrackReminderEnabled()).toBe(false);
    });

    it.each([
        ['corrupt JSON', '{not json'],
        ['wrong type', JSON.stringify({ enabled: 'no', firstReminderMinutes: 'x' })],
        ['missing keys', JSON.stringify({})],
        ['not an object', 'null'],
        ['empty file', '']
    ])('falls back to the defaults on %s', async (_name, content) => {
        writeFileSync(FILE, content);
        const { getTrackReminderSettings } = await load();

        expect(getTrackReminderSettings()).toEqual(DEFAULTS);
    });

    it.each([
        [0, 1],
        [-5, 1],
        [500, 120],
        [120, 120],
        [1, 1]
    ])('clamps a stored %i to %i', async (stored, expected) => {
        writeFileSync(FILE, JSON.stringify({ enabled: true, firstReminderMinutes: stored }));
        const { getTrackReminderSettings } = await load();

        expect(getTrackReminderSettings().firstReminderMinutes).toBe(expected);
    });

    it.each([2.5, '5', null])('uses the default for a stored %s', async (stored) => {
        writeFileSync(FILE, JSON.stringify({ enabled: false, firstReminderMinutes: stored }));
        const { getTrackReminderSettings } = await load();

        expect(getTrackReminderSettings()).toEqual({ enabled: false, firstReminderMinutes: 2 });
    });

    it('persists both fields across a module reload', async () => {
        const first = await load();
        first.setTrackReminderEnabled(false);
        first.setTrackReminderFirstMinutes(10);

        expect(readFileSync(FILE, 'utf8')).toBe('{"enabled":false,"firstReminderMinutes":10}');

        vi.resetModules();
        const second = await load();

        expect(second.getTrackReminderSettings()).toEqual({
            enabled: false,
            firstReminderMinutes: 10
        });
    });

    it('each setter keeps the other field', async () => {
        const { getTrackReminderSettings, setTrackReminderEnabled, setTrackReminderFirstMinutes } =
            await load();

        setTrackReminderFirstMinutes(7);
        setTrackReminderEnabled(false);

        expect(getTrackReminderSettings()).toEqual({ enabled: false, firstReminderMinutes: 7 });
    });

    it('does nothing when the value is unchanged', async () => {
        const {
            setTrackReminderEnabled,
            setTrackReminderFirstMinutes,
            onTrackReminderSettingsChange
        } = await load();
        const listener = vi.fn();
        onTrackReminderSettingsChange(listener);

        setTrackReminderEnabled(true);
        setTrackReminderFirstMinutes(2);

        expect(existsSync(FILE)).toBe(false);
        expect(listener).not.toHaveBeenCalled();
    });

    it('notifies listeners with the full settings once per change and stops after unsubscribe', async () => {
        const {
            setTrackReminderEnabled,
            setTrackReminderFirstMinutes,
            onTrackReminderSettingsChange
        } = await load();
        const listener = vi.fn();
        const unsubscribe = onTrackReminderSettingsChange(listener);

        setTrackReminderEnabled(false);
        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener).toHaveBeenLastCalledWith({ enabled: false, firstReminderMinutes: 2 });

        setTrackReminderFirstMinutes(9);
        expect(listener).toHaveBeenCalledTimes(2);
        expect(listener).toHaveBeenLastCalledWith({ enabled: false, firstReminderMinutes: 9 });

        unsubscribe();
        setTrackReminderEnabled(true);

        expect(listener).toHaveBeenCalledTimes(2);
    });

    it('isolates a throwing listener from the next one', async () => {
        const { setTrackReminderEnabled, onTrackReminderSettingsChange } = await load();
        const next = vi.fn();
        onTrackReminderSettingsChange(() => {
            throw new Error('boom');
        });
        onTrackReminderSettingsChange(next);

        expect(() => setTrackReminderEnabled(false)).not.toThrow();
        expect(next).toHaveBeenCalledWith({ enabled: false, firstReminderMinutes: 2 });
    });

    it.each([0, 121, 2.5, Number.NaN, -1])(
        'rejects %s minutes without writing',
        async (minutes) => {
            const {
                setTrackReminderFirstMinutes,
                getTrackReminderSettings,
                onTrackReminderSettingsChange
            } = await load();
            const listener = vi.fn();
            onTrackReminderSettingsChange(listener);

            expect(() => setTrackReminderFirstMinutes(minutes)).toThrow(RangeError);
            expect(existsSync(FILE)).toBe(false);
            expect(getTrackReminderSettings()).toEqual(DEFAULTS);
            expect(listener).not.toHaveBeenCalled();
        }
    );

    it('throws on write failure and leaves value and listeners untouched', async () => {
        const {
            getTrackReminderSettings,
            setTrackReminderEnabled,
            setTrackReminderFirstMinutes,
            onTrackReminderSettingsChange
        } = await load();
        const listener = vi.fn();
        onTrackReminderSettingsChange(listener);
        rmSync(DIR, { recursive: true, force: true });

        expect(() => setTrackReminderEnabled(false)).toThrow();
        expect(() => setTrackReminderFirstMinutes(9)).toThrow();
        expect(getTrackReminderSettings()).toEqual(DEFAULTS);
        expect(listener).not.toHaveBeenCalled();
    });

    it('keeps the stored value when the write fails', async () => {
        const stored = JSON.stringify({ enabled: false, firstReminderMinutes: 4 });
        writeFileSync(FILE, stored);
        mkdirSync(`${FILE}.tmp`);
        const { setTrackReminderEnabled } = await load();

        expect(() => setTrackReminderEnabled(true)).toThrow();
        expect(readFileSync(FILE, 'utf8')).toBe(stored);
    });

    it('leaves no temp file after a write', async () => {
        const { setTrackReminderEnabled } = await load();

        setTrackReminderEnabled(false);

        expect(existsSync(`${FILE}.tmp`)).toBe(false);
    });
});
