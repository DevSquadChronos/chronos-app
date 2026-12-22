import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DB_DIR = '/tmp/chronos-app-test-tracking-trusted-clock';
const DB_PATH = join(DB_DIR, 'chronos.sqlite3');

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(DB_DIR) }
}));

const START = {
    organizationSlug: 'atlas-labs',
    taskId: 501,
    taskTitle: 'Offline sync',
    projectName: 'Mobile App'
};

const SERVER_NOW = '2026-09-04T13:00:00.000Z';
const SERVER_NOW_MS = Date.parse(SERVER_NOW);
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const SHIFTS = [
    { label: '+1h', ms: HOUR_MS },
    { label: '-1h', ms: -HOUR_MS },
    { label: '+1 day', ms: DAY_MS }
];

function removeDbFiles() {
    for (const suffix of ['', '-wal', '-shm']) {
        rmSync(`${DB_PATH}${suffix}`, { force: true });
    }
}

async function load() {
    vi.resetModules();
    const tracking = await import('@/main/services/tracking');
    const clock = await import('@/main/services/clock');
    const dailyElapsed = await import('@/main/services/tracking/daily-elapsed');

    return { tracking, clock, dailyElapsed };
}

function anchorServerTime(clock: typeof import('@/main/services/clock')) {
    const mono = performance.now();

    expect(clock.recordServerDate(new Date(SERVER_NOW).toUTCString(), mono, mono)).toBe(true);
}

function expectOk<T>(result: { ok: boolean } & Record<string, unknown>): T {
    expect(result.ok).toBe(true);

    return (result as unknown as { value: T }).value;
}

describe('tracking with trusted server time', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(SERVER_NOW));
        mkdirSync(DB_DIR, { recursive: true });
        removeDbFiles();
    });

    afterEach(() => {
        vi.useRealTimers();
        removeDbFiles();
    });

    describe.each(SHIFTS)('when the OS clock is moved $label', ({ ms }) => {
        it('stamps the session start from server time', async () => {
            const { tracking, clock } = await load();
            anchorServerTime(clock);
            vi.setSystemTime(SERVER_NOW_MS + ms);

            const session = expectOk<{ startedAt: string; periods: unknown[] }>(
                tracking.startTracking(START, 'member-1')
            );

            expect(session.startedAt).toBe(SERVER_NOW);
            expect(session.periods).toEqual([{ startedAt: SERVER_NOW, endedAt: null }]);
            expect(tracking.getSnapshot()?.runningSince).toBe(SERVER_NOW_MS);
        });

        it('closes periods at server time and keeps the measured duration', async () => {
            const { tracking, clock } = await load();
            anchorServerTime(clock);
            tracking.startTracking(START, 'member-1');

            vi.advanceTimersByTime(10 * 60 * 1000);
            vi.setSystemTime(Date.now() + ms);
            vi.advanceTimersByTime(20 * 60 * 1000);

            const closed = expectOk<{
                durationMs: number;
                periods: { startedAt: string; endedAt: string | null }[];
            }>(tracking.stopTracking());

            expect(closed.durationMs).toBe(30 * 60 * 1000);
            expect(closed.periods).toEqual([
                { startedAt: SERVER_NOW, endedAt: '2026-09-04T13:30:00.000Z' }
            ]);
        });

        it('counts the session toward the server day', async () => {
            const { tracking, clock } = await load();
            anchorServerTime(clock);
            tracking.startTracking(START, 'member-1');
            vi.advanceTimersByTime(5 * 60 * 1000);
            tracking.stopTracking();

            vi.setSystemTime(Date.now() + ms);

            const today = tracking.listClosedUnsyncedToday('member-1', 'atlas-labs');

            expect(today.map((session) => session.startedAt)).toEqual([SERVER_NOW]);
        });

        it('keeps the daily total on the server day', async () => {
            const { clock, dailyElapsed } = await load();
            anchorServerTime(clock);
            dailyElapsed.resetIfNewDay();

            vi.setSystemTime(SERVER_NOW_MS + ms);

            expect(dailyElapsed.resetIfNewDay()).toBe(false);
        });
    });

    it('records with the OS clock when no server answer arrived yet', async () => {
        const { tracking, clock } = await load();
        expect(clock.isClockVerified()).toBe(false);

        tracking.startTracking(START, 'member-1');
        vi.advanceTimersByTime(15 * 60 * 1000);
        const closed = expectOk<{
            durationMs: number;
            periods: { startedAt: string; endedAt: string | null }[];
        }>(tracking.stopTracking());

        expect(closed.durationMs).toBe(15 * 60 * 1000);
        expect(closed.periods).toEqual([
            { startedAt: SERVER_NOW, endedAt: '2026-09-04T13:15:00.000Z' }
        ]);
        expect(
            tracking.listPendingSessions('member-1').map((session) => session.startedAt)
        ).toEqual([SERVER_NOW]);
    });
});
