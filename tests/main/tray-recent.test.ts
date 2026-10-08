import { describe, expect, it, vi } from 'vitest';
import type { WorkspaceTask } from '@/contracts/organizations';
import type { TrackingSnapshot } from '@/contracts/tracking';

vi.mock('electron', () => ({}));

function task(id: number, overrides: Partial<WorkspaceTask> = {}): WorkspaceTask {
    return {
        id,
        title: `Task ${id}`,
        project: { id: 10, name: 'Project 10' },
        trackedSecondsToday: id * 60,
        lastTrackedAt: null,
        requestedBy: null,
        ...overrides
    };
}

function snapshot(taskId: number): TrackingSnapshot {
    return {
        sessionId: 's1',
        organizationSlug: 'atlas',
        task: { id: taskId, title: `Task ${taskId}`, projectName: 'Project 10' },
        status: 'running',
        startedAt: '2026-10-05T10:00:00.000Z',
        durationMs: 0,
        runningSince: 0,
        syncState: 'synced',
        dailyBaselineMs: 0
    };
}

const at = (minute: number) => `2026-10-05T10:0${minute}:00.000Z`;

describe('buildRecentTasks', () => {
    it('lists tasks newest first, capped at three', async () => {
        const { buildRecentTasks } = await import('@/main/native/tray/recent');
        const tasks = [1, 2, 3, 4, 5].map((id) => task(id));
        const lastTrackedAt = new Map(tasks.map((item) => [item.id, at(item.id)]));

        const recent = buildRecentTasks(tasks, snapshot(5), lastTrackedAt, 0);

        expect(recent.map((item) => item.id)).toEqual([5, 4, 3]);
    });

    it('prefers the local recency over the backend value', async () => {
        const { buildRecentTasks } = await import('@/main/native/tray/recent');
        const tasks = [
            task(1, { lastTrackedAt: at(9) }),
            task(2, { lastTrackedAt: at(1) }),
            task(3, { lastTrackedAt: at(2) })
        ];

        const recent = buildRecentTasks(tasks, snapshot(3), new Map([[2, at(8)]]), 0);

        expect(recent.map((item) => item.id)).toEqual([1, 2, 3]);
    });

    it('drops tasks that have no recency', async () => {
        const { buildRecentTasks } = await import('@/main/native/tray/recent');
        const tasks = [task(1), task(2, { lastTrackedAt: at(2) })];

        const recent = buildRecentTasks(tasks, snapshot(2), new Map(), 0);

        expect(recent.map((item) => item.id)).toEqual([2]);
    });

    it('breaks recency ties by ascending task id', async () => {
        const { buildRecentTasks } = await import('@/main/native/tray/recent');
        const tasks = [3, 1, 2].map((id) => task(id, { lastTrackedAt: at(1) }));

        const recent = buildRecentTasks(tasks, snapshot(1), new Map(), 0);

        expect(recent.map((item) => item.id)).toEqual([1, 2, 3]);
    });

    it('swaps the tracked task into the last slot when it ranks lower', async () => {
        const { buildRecentTasks } = await import('@/main/native/tray/recent');
        const tasks = [1, 2, 3, 4, 5].map((id) => task(id));
        const lastTrackedAt = new Map(tasks.map((item) => [item.id, at(item.id)]));

        const recent = buildRecentTasks(tasks, snapshot(1), lastTrackedAt, 0);

        expect(recent.map((item) => item.id)).toEqual([5, 4, 1]);
        expect(recent.map((item) => item.tracked)).toEqual([false, false, true]);
    });

    it('keeps the tracked task visible when it has no recency', async () => {
        const { buildRecentTasks } = await import('@/main/native/tray/recent');
        const tasks = [1, 2, 3, 4].map((id) => task(id));
        const lastTrackedAt = new Map([
            [1, at(1)],
            [2, at(2)],
            [3, at(3)]
        ]);

        const recent = buildRecentTasks(tasks, snapshot(4), lastTrackedAt, 0);

        expect(recent.map((item) => item.id)).toEqual([3, 2, 4]);
    });

    it('builds the tracked row from the snapshot when the task is not in the list', async () => {
        const { buildRecentTasks } = await import('@/main/native/tray/recent');
        const tasks = [1, 2, 3].map((id) => task(id));
        const lastTrackedAt = new Map(tasks.map((item) => [item.id, at(item.id)]));

        const recent = buildRecentTasks(tasks, snapshot(99), lastTrackedAt, 320);

        expect(recent.at(-1)).toEqual({
            id: 99,
            title: 'Task 99',
            projectName: 'Project 10',
            durationSeconds: 320,
            tracked: true
        });
    });

    it('uses today seconds for other tasks and the live seconds for the tracked one', async () => {
        const { buildRecentTasks } = await import('@/main/native/tray/recent');
        const tasks = [task(1), task(2)];
        const lastTrackedAt = new Map([
            [1, at(1)],
            [2, at(2)]
        ]);

        const recent = buildRecentTasks(tasks, snapshot(2), lastTrackedAt, 332);

        expect(recent).toEqual([
            {
                id: 2,
                title: 'Task 2',
                projectName: 'Project 10',
                durationSeconds: 332,
                tracked: true
            },
            {
                id: 1,
                title: 'Task 1',
                projectName: 'Project 10',
                durationSeconds: 60,
                tracked: false
            }
        ]);
    });

    it('lists only the tracked task when nothing else has a recency', async () => {
        const { buildRecentTasks } = await import('@/main/native/tray/recent');

        const recent = buildRecentTasks([task(1)], snapshot(1), new Map(), 0);

        expect(recent.map((item) => item.id)).toEqual([1]);
        expect(recent[0].tracked).toBe(true);
    });
});
