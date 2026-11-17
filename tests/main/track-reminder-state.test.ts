import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = '/tmp/dtt-app-test-track-reminder-state';
const FILE = join(DIR, 'track-reminder-state.json');
const NOW = new Date(2026, 5, 10, 10, 0, 0).getTime();

vi.mock('electron', () => ({ app: { getPath: () => DIR } }));

async function load() {
    return import('@/main/services/track-reminder/state');
}

const FRESH = { day: '2026-06-10', shownToday: 0, suppressedUntil: 0 };

beforeEach(() => {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    vi.resetModules();
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
    rmSync(DIR, { recursive: true, force: true });
});

describe('track reminder state', () => {
    it('returns a fresh state without a file', async () => {
        const { readReminderState } = await load();

        expect(readReminderState(NOW)).toEqual(FRESH);
    });

    it('returns a fresh state for corrupt JSON', async () => {
        writeFileSync(FILE, '{nope');
        const { readReminderState } = await load();

        expect(readReminderState(NOW)).toEqual(FRESH);
    });

    it.each([
        ['wrong type', { day: '2026-06-10', shownToday: 'x', suppressedUntil: 0 }],
        ['bad day', { day: 'today', shownToday: 0, suppressedUntil: 0 }],
        ['negative count', { day: '2026-06-10', shownToday: -1, suppressedUntil: 0 }],
        ['missing key', { day: '2026-06-10' }]
    ])('returns a fresh state on schema mismatch (%s)', async (_name, value) => {
        writeFileSync(FILE, JSON.stringify(value));
        const { readReminderState } = await load();

        expect(readReminderState(NOW)).toEqual(FRESH);
    });

    it('round-trips and leaves no tmp file', async () => {
        const { readReminderState, writeReminderState } = await load();
        const state = { day: '2026-06-10', shownToday: 2, suppressedUntil: NOW + 5 };

        writeReminderState(state);

        expect(readReminderState(NOW)).toEqual(state);
        expect(existsSync(`${FILE}.tmp`)).toBe(false);
    });

    it('forget deletes the file and tolerates a missing one', async () => {
        const { forgetReminderState, writeReminderState } = await load();

        writeReminderState(FRESH);
        forgetReminderState();
        forgetReminderState();

        expect(existsSync(FILE)).toBe(false);
    });

    it('logs and does not throw when the write fails', async () => {
        rmSync(DIR, { recursive: true, force: true });
        const { writeReminderState } = await load();

        expect(() => writeReminderState(FRESH)).not.toThrow();
        expect(console.error).toHaveBeenCalledWith(
            '[track-reminder] state write failed',
            expect.anything()
        );
    });
});
