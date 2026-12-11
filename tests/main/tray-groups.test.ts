import { describe, expect, it, vi } from 'vitest';
import type { WorkspaceTask } from '@/contracts/organizations';
import type { TrackingSnapshot } from '@/contracts/tracking';

vi.mock('electron', () => ({}));

function task(id: number, projectId: number, projectName = `Project ${projectId}`): WorkspaceTask {
    return {
        id,
        title: `Task ${id}`,
        project: { id: projectId, name: projectName },
        trackedSecondsToday: 0,
        lastTrackedAt: null,
        requestedBy: null
    };
}

function snapshot(taskId: number): TrackingSnapshot {
    return {
        sessionId: 's1',
        organizationSlug: 'atlas',
        task: { id: taskId, title: `Task ${taskId}`, projectName: 'Project 1' },
        status: 'running',
        startedAt: '2026-10-05T10:00:00.000Z',
        durationMs: 0,
        runningSince: 0,
        syncState: 'synced',
        dailyBaselineMs: 0
    };
}

describe('tray groups', () => {
    it('groups tasks by project in first-seen order', async () => {
        const { groupTasksByProject } = await import('@/main/native/tray/groups');

        const groups = groupTasksByProject([task(1, 10), task(2, 20), task(3, 10)]);

        expect(groups.map((group) => group.id)).toEqual([10, 20]);
        expect(groups[0].tasks.map((item) => item.id)).toEqual([1, 3]);
        expect(groups[1].tasks.map((item) => item.id)).toEqual([2]);
    });

    it('leaves out tasks created from a calendar event (DTT-178)', async () => {
        const { groupTasksByProject } = await import('@/main/native/tray/groups');

        const groups = groupTasksByProject([
            task(1, 10),
            { ...task(2, 57, 'Google Calendar'), calendarEventId: '7kq0abc_20261106T123000Z' },
            task(3, 10)
        ]);

        expect(groups.map((group) => group.id)).toEqual([10]);
        expect(groups[0].tasks.map((item) => item.id)).toEqual([1, 3]);
    });

    it('previews the first three tasks when the tracked task is among them', async () => {
        const { groupTasksByProject, previewTasks } = await import('@/main/native/tray/groups');
        const [group] = groupTasksByProject([1, 2, 3, 4, 5].map((id) => task(id, 10)));

        expect(previewTasks(group, snapshot(2)).map((item) => item.id)).toEqual([1, 2, 3]);
    });

    it('swaps the tracked task into the last preview slot when it ranks lower', async () => {
        const { groupTasksByProject, previewTasks } = await import('@/main/native/tray/groups');
        const [group] = groupTasksByProject([1, 2, 3, 4, 5].map((id) => task(id, 10)));

        expect(previewTasks(group, snapshot(5)).map((item) => item.id)).toEqual([1, 2, 5]);
    });

    it('previews the first three tasks when the tracked task is in another project', async () => {
        const { groupTasksByProject, previewTasks } = await import('@/main/native/tray/groups');
        const [group] = groupTasksByProject([1, 2, 3, 4].map((id) => task(id, 10)));

        expect(previewTasks(group, snapshot(99)).map((item) => item.id)).toEqual([1, 2, 3]);
    });

    it('splits a project into preview and overflow without losing or repeating tasks', async () => {
        const { groupTasksByProject, splitProjectTasks } =
            await import('@/main/native/tray/groups');
        const [group] = groupTasksByProject([1, 2, 3, 4, 5].map((id) => task(id, 10)));

        const { visible, overflow } = splitProjectTasks(group, snapshot(5));

        expect(visible.map((item) => item.id)).toEqual([1, 2, 5]);
        expect(overflow.map((item) => item.id)).toEqual([3, 4]);
    });
});
