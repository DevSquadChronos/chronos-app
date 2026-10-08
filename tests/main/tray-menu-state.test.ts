import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceTask } from '@/contracts/organizations';
import type { TrackingSnapshot } from '@/contracts/tracking';

const loadTasks = vi.fn();
const seedDailyMs = vi.fn();
const totalElapsedMs = vi.fn();
const getLastTrackedAtByTaskId = vi.fn();

vi.mock('electron', () => ({}));

vi.mock('@/main/native/tray/tasks', () => ({
    loadTasks: (...args: unknown[]) => loadTasks(...args)
}));

vi.mock('@/main/services/tracking/daily-elapsed', () => ({
    seedDailyMs: (...args: unknown[]) => seedDailyMs(...args),
    totalElapsedMs: (...args: unknown[]) => totalElapsedMs(...args)
}));

vi.mock('@/main/services/recent-tracked-tasks', () => ({
    getLastTrackedAtByTaskId: () => getLastTrackedAtByTaskId()
}));

function task(id: number, lastTrackedAt: string | null = null): WorkspaceTask {
    return {
        id,
        title: `Task ${id}`,
        project: { id: 10, name: 'Project 10' },
        trackedSecondsToday: id * 60,
        lastTrackedAt,
        requestedBy: null
    };
}

function snapshot(taskId: number, status: 'running' | 'paused' = 'running'): TrackingSnapshot {
    return {
        sessionId: 's1',
        organizationSlug: 'atlas',
        task: { id: taskId, title: `Task ${taskId}`, projectName: 'Project 10' },
        status,
        startedAt: '2026-10-05T10:00:00.000Z',
        durationMs: 12_000,
        runningSince: status === 'running' ? 5_000 : null,
        syncState: 'synced',
        dailyBaselineMs: 300_000
    };
}

describe('buildTrayMenuState', () => {
    beforeEach(() => {
        vi.resetModules();
        loadTasks.mockReset();
        seedDailyMs.mockReset();
        totalElapsedMs.mockReset().mockReturnValue(332_900);
        getLastTrackedAtByTaskId.mockReset().mockReturnValue(new Map());
    });

    it('reports idle with no session and skips the task load', async () => {
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(null, () => null, true);

        expect(state).toEqual({
            signedIn: true,
            status: 'idle',
            organizationSlug: null,
            session: null,
            tasksUnavailable: false,
            recent: [],
            projects: []
        });
        expect(loadTasks).not.toHaveBeenCalled();
    });

    it('carries the signed-out flag', async () => {
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(null, () => null, false);

        expect(state.signedIn).toBe(false);
    });

    it.each(['running', 'paused'] as const)('maps a %s session', async (status) => {
        loadTasks.mockResolvedValue({ ok: true, value: [task(1), task(2)] });
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(snapshot(2, status), () => null, true);

        expect(state.status).toBe(status);
        expect(state.organizationSlug).toBe('atlas');
        expect(state.tasksUnavailable).toBe(false);
        expect(state.session).toEqual({
            taskId: 2,
            taskTitle: 'Task 2',
            projectName: 'Project 10',
            durationMs: 12_000,
            runningSince: status === 'running' ? 5_000 : null,
            dailyBaselineMs: 300_000
        });
        expect(seedDailyMs).toHaveBeenCalled();
    });

    it('builds the recent list from the local recency and the live tracked seconds', async () => {
        loadTasks.mockResolvedValue({
            ok: true,
            value: [task(1, '2026-10-05T09:00:00.000Z'), task(2), task(3)]
        });
        getLastTrackedAtByTaskId.mockReturnValue(
            new Map([
                [2, '2026-10-05T10:00:00.000Z'],
                [3, '2026-10-05T09:30:00.000Z']
            ])
        );
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(snapshot(2), () => null, true);

        expect(state.recent).toEqual([
            {
                id: 2,
                title: 'Task 2',
                projectName: 'Project 10',
                durationSeconds: 332,
                tracked: true
            },
            {
                id: 3,
                title: 'Task 3',
                projectName: 'Project 10',
                durationSeconds: 180,
                tracked: false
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

    it('groups every task by project in first-seen order and flags the tracked one', async () => {
        const other = (id: number, projectId: number): WorkspaceTask => ({
            ...task(id),
            project: { id: projectId, name: `Project ${projectId}` }
        });
        loadTasks.mockResolvedValue({
            ok: true,
            value: [other(1, 10), other(2, 20), other(3, 10), other(4, 10), other(5, 10)]
        });
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(snapshot(3), () => null, true);

        expect(state.projects).toEqual([
            {
                id: 10,
                name: 'Project 10',
                tasks: [
                    { id: 1, title: 'Task 1', tracked: false },
                    { id: 3, title: 'Task 3', tracked: true },
                    { id: 4, title: 'Task 4', tracked: false },
                    { id: 5, title: 'Task 5', tracked: false }
                ]
            },
            { id: 20, name: 'Project 20', tasks: [{ id: 2, title: 'Task 2', tracked: false }] }
        ]);
    });

    it('falls back to the backend recency when the local file cannot be read', async () => {
        loadTasks.mockResolvedValue({
            ok: true,
            value: [task(1, '2026-10-05T09:00:00.000Z'), task(2, '2026-10-05T08:00:00.000Z')]
        });
        getLastTrackedAtByTaskId.mockImplementation(() => {
            throw new Error('unreadable');
        });
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(snapshot(1), () => null, true);

        expect(state.recent.map((item) => item.id)).toEqual([1, 2]);
    });

    it('keeps the session and flags tasks unavailable, logging only the error code', async () => {
        loadTasks.mockResolvedValue({ ok: false, error: { code: 'network_error' } });
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(snapshot(1), () => null, true);

        expect(state.tasksUnavailable).toBe(true);
        expect(state.recent).toEqual([]);
        expect(state.projects).toEqual([]);
        expect(state.session?.taskId).toBe(1);
        expect(error).toHaveBeenCalledWith('[tray] task list failed', 'network_error');
        error.mockRestore();
    });
});
