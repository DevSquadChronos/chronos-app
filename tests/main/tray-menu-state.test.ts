import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceTask } from '@/contracts/organizations';
import type { TrackingSnapshot } from '@/contracts/tracking';

const loadTasks = vi.fn();
const seedDailyMs = vi.fn();
const getDailyBaselineMs = vi.fn();
const getLastTrackedAtByTaskId = vi.fn();
const getActiveOrganizationSlug = vi.fn();

vi.mock('electron', () => ({}));

vi.mock('@/main/native/tray/tasks', () => ({
    loadTasks: (...args: unknown[]) => loadTasks(...args)
}));

vi.mock('@/main/services/tracking/daily-elapsed', () => ({
    seedDailyMs: (...args: unknown[]) => seedDailyMs(...args),
    getDailyBaselineMs: (...args: unknown[]) => getDailyBaselineMs(...args)
}));

vi.mock('@/main/services/recent-tracked-tasks', () => ({
    getLastTrackedAtByTaskId: () => getLastTrackedAtByTaskId()
}));

vi.mock('@/main/services/active-organization', () => ({
    getActiveOrganizationSlug: () => getActiveOrganizationSlug()
}));

function task(id: number, projectId = 10): WorkspaceTask {
    return {
        id,
        title: `Task ${id}`,
        jiraKey: null,
        project: { id: projectId, name: `Project ${projectId}` },
        trackedSecondsToday: id * 60,
        lastTrackedAt: null,
        requestedBy: null
    };
}

function snapshot(taskId: number, status: 'running' | 'paused' = 'running'): TrackingSnapshot {
    return {
        sessionId: 's1',
        organizationSlug: 'atlas',
        task: { id: taskId, title: `Task ${taskId}`, projectName: 'Project 10' },
        status,
        startedAt: '2026-10-13T10:00:00.000Z',
        durationMs: 12_000,
        runningSince: status === 'running' ? 5_000 : null,
        syncState: 'synced',
        dailyBaselineMs: 300_000
    };
}

const daily: Record<number, number> = { 1: 60_000, 3: 180_000 };

describe('buildTrayMenuState (DTT-181)', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 9, 13, 15, 0, 0));
        loadTasks.mockReset().mockResolvedValue({ ok: true, value: [task(1), task(2), task(3)] });
        seedDailyMs.mockReset();
        getDailyBaselineMs.mockReset().mockImplementation((id: number) => daily[id] ?? 0);
        getLastTrackedAtByTaskId.mockReset().mockReturnValue(new Map());
        getActiveOrganizationSlug.mockReset().mockReturnValue('atlas');
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('reports idle with empty lists and no task load when no organization is known', async () => {
        getActiveOrganizationSlug.mockReturnValue(null);
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(null, () => null, true);

        expect(state).toEqual({
            signedIn: true,
            status: 'idle',
            organizationSlug: null,
            session: null,
            lastTask: null,
            workedTodayMs: 0,
            tasksUnavailable: false,
            today: [],
            recent: [],
            tasks: []
        });
        expect(loadTasks).not.toHaveBeenCalled();
    });

    it('carries the signed-out flag', async () => {
        getActiveOrganizationSlug.mockReturnValue(null);
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(null, () => null, false);

        expect(state.signedIn).toBe(false);
    });

    it.each(['running', 'paused'] as const)('maps a %s session', async (status) => {
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');
        const current = snapshot(2, status);

        const state = await buildTrayMenuState(current, () => null, true);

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
        expect(loadTasks).toHaveBeenCalledWith(expect.any(Function), 'atlas');
        expect(seedDailyMs).toHaveBeenCalledWith([task(1), task(2), task(3)], current);
    });

    it('prefers the session organization over the active one', async () => {
        getActiveOrganizationSlug.mockReturnValue('orbit');
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        await buildTrayMenuState(snapshot(2), () => null, true);

        expect(loadTasks).toHaveBeenCalledWith(expect.any(Function), 'atlas');
    });

    it('falls back to the active organization while stopped', async () => {
        getActiveOrganizationSlug.mockReturnValue('orbit');
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(null, () => null, true);

        expect(state.status).toBe('idle');
        expect(state.organizationSlug).toBe('orbit');
        expect(loadTasks).toHaveBeenCalledWith(expect.any(Function), 'orbit');
        expect(seedDailyMs).toHaveBeenCalledWith([task(1), task(2), task(3)], null);
    });

    it('lists every task flat with its project for search', async () => {
        loadTasks.mockResolvedValue({ ok: true, value: [task(1), task(4, 20)] });
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(null, () => null, true);

        expect(state.tasks).toEqual([
            { id: 1, title: 'Task 1', projectName: 'Project 10' },
            { id: 4, title: 'Task 4', projectName: 'Project 20' }
        ]);
        expect(state).not.toHaveProperty('projects');
    });

    it('labels a jira task with its key', async () => {
        loadTasks.mockResolvedValue({ ok: true, value: [{ ...task(1), jiraKey: 'MOB-1' }] });
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(null, () => null, true);

        expect(state.tasks).toEqual([
            { id: 1, title: 'MOB-1 · Task 1', projectName: 'Project 10' }
        ]);
    });

    it('builds today and recently timed from the daily totals and the local history', async () => {
        getLastTrackedAtByTaskId.mockReturnValue(
            new Map([
                [1, new Date(2026, 9, 13, 9, 0).toISOString()],
                [2, new Date(2026, 9, 12, 9, 0).toISOString()]
            ])
        );
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(null, () => null, true);

        expect(state.today.map((row) => [row.id, row.todayMs])).toEqual([
            [1, 60_000],
            [3, 180_000]
        ]);
        expect(state.recent.map((row) => row.id)).toEqual([2]);
    });

    it('sums worked today over the daily totals plus the session closed time', async () => {
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        expect((await buildTrayMenuState(null, () => null, true)).workedTodayMs).toBe(240_000);
        expect((await buildTrayMenuState(snapshot(2), () => null, true)).workedTodayMs).toBe(
            252_000
        );
    });

    it('picks the most recently timed org task as the last task', async () => {
        getLastTrackedAtByTaskId.mockReturnValue(
            new Map([
                [99, '2026-10-13T12:00:00.000Z'],
                [3, '2026-10-13T11:00:00.000Z'],
                [1, '2026-10-12T11:00:00.000Z']
            ])
        );
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(null, () => null, true);

        expect(state.lastTask).toEqual({ id: 3, title: 'Task 3', projectName: 'Project 10' });
    });

    it('has no last task without local history', async () => {
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(null, () => null, true);

        expect(state.lastTask).toBeNull();
    });

    it('treats an unreadable history file as empty', async () => {
        getLastTrackedAtByTaskId.mockImplementation(() => {
            throw new Error('unreadable');
        });
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(null, () => null, true);

        expect(state.lastTask).toBeNull();
        expect(state.recent).toEqual([]);
    });

    it('keeps the session and flags tasks unavailable, logging only the error code', async () => {
        loadTasks.mockResolvedValue({ ok: false, error: { code: 'network_error' } });
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { buildTrayMenuState } = await import('@/main/native/tray/menu-state');

        const state = await buildTrayMenuState(snapshot(1), () => null, true);

        expect(state.tasksUnavailable).toBe(true);
        expect(state.today).toEqual([]);
        expect(state.recent).toEqual([]);
        expect(state.tasks).toEqual([]);
        expect(state.workedTodayMs).toBe(12_000);
        expect(state.session?.taskId).toBe(1);
        expect(error).toHaveBeenCalledWith('[tray] task list failed', 'network_error');
        error.mockRestore();
    });
});
