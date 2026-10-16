import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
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
