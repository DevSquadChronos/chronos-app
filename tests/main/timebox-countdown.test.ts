import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrackingSnapshot } from '@/contracts/tracking';
import type { Timebox } from '@/contracts/timebox';
import type { WorkspaceTask } from '@/contracts/organizations';

const MINUTE = 60_000;
const START = new Date(2026, 10, 10, 10, 0, 0).getTime();
const TODAY = '2026-11-10';

vi.mock('electron', () => ({}));

let seeded = true;

vi.mock('@/main/services/tracking/daily-elapsed', () => ({
    hasDailyBase: () => seeded
}));

function timebox(overrides: Partial<Timebox> = {}): Timebox {
    return {
        taskId: 42,
        limitSeconds: 120 * 60,
        counts: 'today',
        onLimit: 'notify',
        warnBeforeLimit: true,
        warningSent: false,
        limitSent: false,
        ...overrides
    };
}

function task(box: Timebox | null, overrides: Partial<WorkspaceTask> = {}): WorkspaceTask {
    return {
        id: 42,
        title: 'Design system audit',
        project: { id: 1, name: 'Website' },
        trackedSecondsToday: 75 * 60,
        trackedSecondsAllTime: 75 * 60,
        lastTrackedAt: null,
        requestedBy: null,
        pinnedToday: true,
        timebox: box,
        ...overrides
    };
}

function snapshot(overrides: Partial<TrackingSnapshot> = {}): TrackingSnapshot {
    return {
        sessionId: 'session-1',
        organizationSlug: 'atlas',
        task: { id: 42, title: 'Design system audit', projectName: 'Website' },
        status: 'running',
        startedAt: new Date(START).toISOString(),
        durationMs: 0,
        runningSince: START,
        syncState: 'synced',
        dailyBaselineMs: 75 * MINUTE,
        ...overrides
    };
}

async function load(
    box: Timebox | null,
    taskOverrides: Partial<WorkspaceTask> = {},
    fetchedDay = TODAY
) {
    const cache = await import('@/main/services/timebox/cache');
    const { timeboxCountdown } = await import('@/main/services/timebox/countdown');

    cache.replaceTimeboxes('atlas', [task(box, taskOverrides)], fetchedDay);

    return timeboxCountdown;
}

describe('timebox countdown', () => {
    beforeEach(() => {
        vi.resetModules();
        seeded = true;
    });

    it('is null without a tracking session', async () => {
        const timeboxCountdown = await load(timebox());

        expect(timeboxCountdown(null, START)).toBeNull();
    });

    it('is null when the current task has no timebox', async () => {
        const timeboxCountdown = await load(null);

        expect(timeboxCountdown(snapshot(), START)).toBeNull();
    });

    it('is null for a task missing from the cache', async () => {
        const timeboxCountdown = await load(timebox());

        expect(
            timeboxCountdown(snapshot({ task: { id: 7, title: 'Other', projectName: 'X' } }), START)
        ).toBeNull();
    });

    it('subtracts today tracked time from the limit for a Today timebox', async () => {
        const timeboxCountdown = await load(timebox());

        expect(timeboxCountdown(snapshot(), START)).toEqual({
            remainingSeconds: 45 * 60,
            onLimit: 'notify'
        });
        expect(timeboxCountdown(snapshot(), START + 10 * MINUTE)?.remainingSeconds).toBe(35 * 60);
    });

    it('adds time tracked before today for an All time timebox', async () => {
        const timeboxCountdown = await load(
            timebox({ counts: 'all_time', limitSeconds: 600 * 60 }),
            {
                trackedSecondsAllTime: 375 * 60
            }
        );

        expect(timeboxCountdown(snapshot(), START)?.remainingSeconds).toBe(225 * 60);
    });

    it('stays frozen while the timer is paused', async () => {
        const timeboxCountdown = await load(timebox());
        const paused = snapshot({ status: 'paused', runningSince: null, durationMs: 5 * MINUTE });

        expect(timeboxCountdown(paused, START)?.remainingSeconds).toBe(40 * 60);
        expect(timeboxCountdown(paused, START + 30 * MINUTE)?.remainingSeconds).toBe(40 * 60);
    });

    it('ignores the cached today total once it was fetched on an earlier day', async () => {
        seeded = false;
        const timeboxCountdown = await load(timebox(), {}, '2026-11-09');

        expect(timeboxCountdown(snapshot(), START)?.remainingSeconds).toBe(120 * 60);
    });

    it('uses the cached today total when the tray has no daily base yet', async () => {
        seeded = false;
        const timeboxCountdown = await load(timebox());

        expect(timeboxCountdown(snapshot({ dailyBaselineMs: 0 }), START)?.remainingSeconds).toBe(
            45 * 60
        );
    });

    it('drops partial seconds of tracked time so it ticks with the timer', async () => {
        const timeboxCountdown = await load(timebox());

        expect(timeboxCountdown(snapshot(), START + 400)?.remainingSeconds).toBe(45 * 60);
        expect(timeboxCountdown(snapshot(), START + 1_000)?.remainingSeconds).toBe(45 * 60 - 1);
    });

    it('goes negative past the limit and passes the limit option through', async () => {
        const timeboxCountdown = await load(timebox({ onLimit: 'notify_and_pause' }));

        expect(timeboxCountdown(snapshot(), START + 50 * MINUTE)).toEqual({
            remainingSeconds: -5 * 60,
            onLimit: 'notify_and_pause'
        });
    });
});
