import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import useTasks from '@/renderer/hooks/use-tasks';

const TASKS = [
    { id: 1, title: 'Offline sync', project: { id: 7, name: 'Mobile App' }, pinnedToday: false },
    { id: 2, title: 'Retry queue', project: { id: 7, name: 'Mobile App' }, pinnedToday: false }
];

describe('useTasks patchTask', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    async function setup() {
        window.api = { tasks: { list: vi.fn().mockResolvedValue({ ok: true, tasks: TASKS }) } };
        const hook = renderHook(() => useTasks('acme', 'ready'));
        await waitFor(() => expect(hook.result.current.tasks).toHaveLength(2));

        return hook;
    }

    it('patches one task in place', async () => {
        const { result } = await setup();

        act(() => result.current.patchTask(2, { pinnedToday: true }));

        expect(result.current.tasks.map((task) => task.pinnedToday)).toEqual([false, true]);
        expect(result.current.tasks[1].title).toBe('Retry queue');
    });

    it('ignores an unknown task', async () => {
        const { result } = await setup();
        const before = result.current.tasks;

        act(() => result.current.patchTask(99, { pinnedToday: true }));

        expect(result.current.tasks).toBe(before);
    });
});

describe('useTasks addTask (DTT-167)', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    async function setup() {
        window.api = { tasks: { list: vi.fn().mockResolvedValue({ ok: true, tasks: TASKS }) } };
        const hook = renderHook(() => useTasks('acme', 'ready'));
        await waitFor(() => expect(hook.result.current.tasks).toHaveLength(2));

        return hook;
    }

    it('appends a new task', async () => {
        const { result } = await setup();
        const created = { ...TASKS[0], id: 3, title: 'New one', pinnedToday: true };

        act(() => result.current.addTask(created));

        expect(result.current.tasks.map((task) => task.id)).toEqual([1, 2, 3]);
    });

    it('replaces a task with the same id instead of duplicating it', async () => {
        const { result } = await setup();

        act(() => result.current.addTask({ ...TASKS[1], title: 'Renamed' }));

        expect(result.current.tasks.map((task) => task.title)).toEqual(['Offline sync', 'Renamed']);
    });
});

describe('useTasks addTask on an empty list', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('leaves the empty state when the first task is created, without a refetch', async () => {
        const list = vi.fn().mockResolvedValue({ ok: true, tasks: [] });

        window.api = { tasks: { list } };

        const { result } = renderHook(() => useTasks('acme', 'ready'));

        await waitFor(() => expect(result.current.status).toBe('empty'));

        act(() => result.current.addTask({ ...TASKS[0], id: 3, pinnedToday: true }));

        expect(result.current.status).toBe('ready');
        expect(result.current.tasks.map((task) => task.id)).toEqual([3]);
        expect(list).toHaveBeenCalledTimes(1);
    });

    it('does not hide a load error when a task is added', async () => {
        window.api = {
            tasks: {
                list: vi.fn().mockResolvedValue({ ok: false, error: { code: 'network_error' } })
            }
        };

        const { result } = renderHook(() => useTasks('acme', 'ready'));

        await waitFor(() => expect(result.current.status).toBe('error'));

        act(() => result.current.addTask({ ...TASKS[0], id: 3 }));

        expect(result.current.status).toBe('error');
    });
});
