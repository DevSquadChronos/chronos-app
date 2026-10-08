import { beforeEach, describe, expect, it } from 'vitest';
import {
    getDailyBaselineMs,
    reseedDailyMs,
    resetDailyElapsed,
    seedDailyMs
} from '@/main/services/tracking/daily-elapsed';
import type { WorkspaceTask } from '@/contracts/organizations';
import type { TrackingSnapshot } from '@/contracts/tracking';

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
});
