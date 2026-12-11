import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceTask } from '@/contracts/organizations';
import type { TrackingSnapshot } from '@/contracts/tracking';
import { setActiveTimeZone } from '@/helpers/timezone';
import {
    getDailyBaselineMs,
    noteSessionChange,
    reseedDailyMs,
    resetDailyElapsed,
    resetIfNewDay,
    seedDailyMs
} from '@/main/services/tracking/daily-elapsed';

function task(id: number, trackedSecondsToday: number): WorkspaceTask {
    return {
        id,
        title: `Task ${id}`,
        project: { id: 2, name: 'Mobile App' },
        trackedSecondsToday
    } as WorkspaceTask;
}

function snapshot(taskId: number, durationMs: number): TrackingSnapshot {
    return {
        sessionId: 'session-1',
        organizationSlug: 'atlas-labs',
        task: { id: taskId, title: `Task ${taskId}`, projectName: 'Mobile App' },
        status: 'paused',
        startedAt: '2026-09-04T13:00:00.000Z',
        durationMs,
        runningSince: null,
        syncState: 'synced',
        dailyBaselineMs: 0
    };
}

describe('daily elapsed baselines', () => {
    beforeEach(() => {
        resetDailyElapsed();
    });

    it('seeds a task once and keeps the first value', () => {
        seedDailyMs([task(501, 270)], snapshot(501, 78_000));
        seedDailyMs([task(501, 150)], snapshot(501, 78_000));

        expect(getDailyBaselineMs(501)).toBe(192_000);
    });

    it('reseeds an already seeded task from fresh backend totals', () => {
        seedDailyMs([task(501, 270), task(502, 60)], snapshot(501, 78_000));

        reseedDailyMs([task(501, 150), task(502, 0)], snapshot(501, 78_000));

        expect(getDailyBaselineMs(501)).toBe(72_000);
        expect(getDailyBaselineMs(502)).toBe(0);
    });

    it('takes the running session out of the tracked task total and not out of the others', () => {
        reseedDailyMs([task(501, 270), task(502, 60)], snapshot(501, 78_000));

        expect(getDailyBaselineMs(501)).toBe(192_000);
        expect(getDailyBaselineMs(502)).toBe(60_000);
    });

    it('never goes below zero when the backend total is smaller than the running session', () => {
        reseedDailyMs([task(501, 10)], snapshot(501, 78_000));

        expect(getDailyBaselineMs(501)).toBe(0);
    });

    it('leaves tasks that are not in the fresh list untouched', () => {
        seedDailyMs([task(503, 90)], snapshot(501, 0));

        reseedDailyMs([task(501, 30)], snapshot(501, 0));

        expect(getDailyBaselineMs(503)).toBe(90_000);
    });

    it('seeds every task at its backend total when no session is open', () => {
        seedDailyMs([task(501, 270), task(502, 60)], null);

        expect(getDailyBaselineMs(501)).toBe(270_000);
        expect(getDailyBaselineMs(502)).toBe(60_000);
    });

    it('reseeds every task at its backend total when no session is open', () => {
        seedDailyMs([task(501, 270)], snapshot(501, 78_000));

        reseedDailyMs([task(501, 300)], null);

        expect(getDailyBaselineMs(501)).toBe(300_000);
    });
});

describe('daily elapsed day guard', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 9, 13, 23, 59, 0));
        resetDailyElapsed();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('keeps the totals within the same local day', () => {
        resetIfNewDay();
        seedDailyMs([task(501, 270)], null);
        vi.setSystemTime(new Date(2026, 9, 13, 23, 59, 59));

        expect(resetIfNewDay()).toBe(false);
        expect(getDailyBaselineMs(501)).toBe(270_000);
    });

    it('clears the totals once the local date changes', () => {
        resetIfNewDay();
        seedDailyMs([task(501, 270)], null);
        vi.setSystemTime(new Date(2026, 9, 14, 0, 0, 1));

        expect(resetIfNewDay()).toBe(true);
        expect(getDailyBaselineMs(501)).toBe(0);
        expect(resetIfNewDay()).toBe(false);
    });
});

describe('daily elapsed reseed while the backend lags', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 9, 13, 12, 0, 0));
        resetDailyElapsed();
        seedDailyMs([task(501, 60)], null);
        noteSessionChange(snapshot(501, 300_000));
        noteSessionChange(null);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('adds the closed session to the task total', () => {
        expect(getDailyBaselineMs(501)).toBe(360_000);
    });

    it('keeps the local total when the backend has not recorded the session yet', () => {
        reseedDailyMs([task(501, 60)], null);

        expect(getDailyBaselineMs(501)).toBe(360_000);
    });

    it('takes the backend total once it has caught up', () => {
        reseedDailyMs([task(501, 400)], null);

        expect(getDailyBaselineMs(501)).toBe(400_000);
    });

    it('trusts the backend again after the grace window, so edits and deletes show', () => {
        vi.setSystemTime(new Date(2026, 9, 13, 12, 2, 1));

        reseedDailyMs([task(501, 60)], null);

        expect(getDailyBaselineMs(501)).toBe(60_000);
    });

    it('still lowers a task that was never tracked locally', () => {
        seedDailyMs([task(502, 600)], null);

        reseedDailyMs([task(502, 120)], null);

        expect(getDailyBaselineMs(502)).toBe(120_000);
    });

    it('forgets the local gain when the totals are reset', () => {
        resetDailyElapsed();
        seedDailyMs([task(501, 60)], null);

        reseedDailyMs([task(501, 30)], null);

        expect(getDailyBaselineMs(501)).toBe(30_000);
    });
});

describe('daily elapsed day guard under another timezone', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-10-13T14:30:00Z'));
        resetDailyElapsed();
    });

    afterEach(() => {
        setActiveTimeZone(null);
        vi.useRealTimers();
    });

    it('rolls over at midnight of the active timezone, not the computer', () => {
        setActiveTimeZone('Asia/Tokyo');
        resetIfNewDay();
        seedDailyMs([task(501, 270)], null);

        vi.setSystemTime(new Date('2026-10-13T14:59:59Z'));
        expect(resetIfNewDay()).toBe(false);

        vi.setSystemTime(new Date('2026-10-13T15:00:01Z'));
        expect(resetIfNewDay()).toBe(true);
        expect(getDailyBaselineMs(501)).toBe(0);
    });

    it('rolls over when the timezone moves the date', () => {
        setActiveTimeZone('Asia/Tokyo');
        resetIfNewDay();
        seedDailyMs([task(501, 270)], null);

        setActiveTimeZone('Pacific/Kiritimati');

        expect(resetIfNewDay()).toBe(true);
    });
});
