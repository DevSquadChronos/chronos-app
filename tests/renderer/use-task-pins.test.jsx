import { act, cleanup, renderHook } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useTaskPins from '@/renderer/hooks/use-task-pins';

const TASKS = [
    { id: 1, title: 'Offline sync', pinnedToday: false },
    { id: 2, title: 'Retry queue', pinnedToday: true }
];

function deferred() {
    let resolve;
    const promise = new Promise((res) => {
        resolve = res;
    });

    return { promise, resolve };
}

function setup({ slug = 'acme', tasks = TASKS, onConfirmed } = {}) {
    const patchTask = vi.fn();
    const hook = renderHook(
        ({ slug: s, tasks: t }) => {
            const [list, setList] = useState(t);

            useEffect(() => setList(t), [t]);

            patchTask.mockImplementation((id, patch) =>
                setList((current) =>
                    current.map((task) => (task.id === id ? { ...task, ...patch } : task))
                )
            );

            return useTaskPins(s, list, patchTask, { onConfirmed });
        },
        { initialProps: { slug, tasks } }
    );

    return { ...hook, patchTask };
}

describe('useTaskPins', () => {
    let setPinned;

    beforeEach(() => {
        setPinned = vi.fn();
        window.api = { tasks: { setPinned } };
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        delete window.api;
    });

    it('reads the pin state Chronos reported', () => {
        const { result } = setup();

        expect(result.current.isPinned(1)).toBe(false);
        expect(result.current.isPinned(2)).toBe(true);
        expect(result.current.isPinned(99)).toBe(false);
    });

    it('flips the state before Chronos answers', () => {
        setPinned.mockReturnValue(new Promise(() => {}));
        const { result } = setup();

        act(() => result.current.setPinned(1, true));

        expect(result.current.isPinned(1)).toBe(true);
        expect(setPinned).toHaveBeenCalledWith('acme', 1, true);
    });

    it('patches the task with the confirmed state and drops the override', async () => {
        setPinned.mockResolvedValue({ ok: true, taskId: 1, pinnedToday: true });
        const { result, rerender, patchTask } = setup();

        await act(async () => result.current.setPinned(1, true));

        expect(patchTask).toHaveBeenCalledWith(1, { pinnedToday: true });

        rerender({ slug: 'acme', tasks: [{ ...TASKS[0], pinnedToday: true }, TASKS[1]] });

        expect(result.current.isPinned(1)).toBe(true);
    });

    it('keeps one request in flight and sends the last click once it settles', async () => {
        const first = deferred();
        const second = deferred();
        setPinned.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
        const { result, patchTask } = setup();

        act(() => result.current.setPinned(1, true));
        act(() => result.current.setPinned(1, false));
        act(() => result.current.setPinned(1, true));
        act(() => result.current.setPinned(1, false));

        expect(setPinned).toHaveBeenCalledTimes(1);
        expect(result.current.isPinned(1)).toBe(false);

        await act(async () => first.resolve({ ok: true, taskId: 1, pinnedToday: true }));

        expect(setPinned).toHaveBeenCalledTimes(2);
        expect(setPinned).toHaveBeenLastCalledWith('acme', 1, false);
        expect(result.current.isPinned(1)).toBe(false);

        await act(async () => second.resolve({ ok: true, taskId: 1, pinnedToday: false }));

        expect(setPinned).toHaveBeenCalledTimes(2);
        expect(patchTask).toHaveBeenLastCalledWith(1, { pinnedToday: false });
    });

    it('sends nothing more when the last click matches what Chronos confirmed', async () => {
        const first = deferred();
        setPinned.mockReturnValueOnce(first.promise);
        const { result } = setup();

        act(() => result.current.setPinned(1, true));
        act(() => result.current.setPinned(1, false));
        act(() => result.current.setPinned(1, true));

        await act(async () => first.resolve({ ok: true, taskId: 1, pinnedToday: true }));

        expect(setPinned).toHaveBeenCalledTimes(1);
        expect(result.current.isPinned(1)).toBe(true);
    });

    it.each(['network_error', 'unknown_error', 'forbidden', 'session_expired'])(
        'reverts and raises a notice on %s',
        async (code) => {
            setPinned.mockResolvedValue({ ok: false, error: { code } });
            const { result, patchTask } = setup();

            await act(async () => result.current.setPinned(1, true));

            expect(result.current.isPinned(1)).toBe(false);
            expect(result.current.notice).toBe("Couldn't update your plan. Try again.");
            expect(patchTask).not.toHaveBeenCalled();
        }
    );

    it('reverts when the bridge call rejects', async () => {
        setPinned.mockRejectedValue(new Error('bridge down'));
        const { result } = setup();

        await act(async () => result.current.setPinned(2, false));

        expect(result.current.isPinned(2)).toBe(true);
        expect(result.current.notice).not.toBeNull();
    });

    it('hides the notice after 4 seconds', async () => {
        vi.useFakeTimers();
        setPinned.mockResolvedValue({ ok: false, error: { code: 'network_error' } });
        const { result } = setup();

        await act(async () => result.current.setPinned(1, true));
        expect(result.current.notice).not.toBeNull();

        act(() => vi.advanceTimersByTime(4000));

        expect(result.current.notice).toBeNull();
    });

    it('clears the notice on the next successful toggle', async () => {
        setPinned
            .mockResolvedValueOnce({ ok: false, error: { code: 'network_error' } })
            .mockResolvedValueOnce({ ok: true, taskId: 1, pinnedToday: true });
        const { result } = setup();

        await act(async () => result.current.setPinned(1, true));
        await act(async () => result.current.setPinned(1, true));

        expect(result.current.notice).toBeNull();
    });

    it('unpins silently when the task is no longer available', async () => {
        setPinned.mockResolvedValue({ ok: false, error: { code: 'not_found' } });
        const { result, patchTask } = setup();

        await act(async () => result.current.setPinned(2, false));

        expect(patchTask).toHaveBeenCalledWith(2, { pinnedToday: false });
        expect(result.current.isPinned(2)).toBe(false);
        expect(result.current.notice).toBeNull();
    });

    it('treats a not_found while pinning as not pinned, with no notice', async () => {
        setPinned.mockResolvedValue({ ok: false, error: { code: 'not_found' } });
        const { result, patchTask } = setup();

        await act(async () => result.current.setPinned(1, true));

        expect(patchTask).toHaveBeenCalledWith(1, { pinnedToday: false });
        expect(result.current.isPinned(1)).toBe(false);
        expect(result.current.notice).toBeNull();
    });

    it('drops overrides and the notice when the organization changes', async () => {
        setPinned
            .mockResolvedValueOnce({ ok: false, error: { code: 'network_error' } })
            .mockReturnValueOnce(new Promise(() => {}));
        const { result, rerender } = setup();

        await act(async () => result.current.setPinned(1, true));
        act(() => result.current.setPinned(1, true));
        expect(result.current.isPinned(1)).toBe(true);

        rerender({ slug: 'other', tasks: TASKS });

        expect(result.current.isPinned(1)).toBe(false);
        expect(result.current.notice).toBeNull();
    });

    it('ignores a late answer from the previous organization', async () => {
        const pending = deferred();
        setPinned.mockReturnValueOnce(pending.promise);
        const { result, rerender, patchTask } = setup();

        act(() => result.current.setPinned(1, true));
        rerender({ slug: 'other', tasks: TASKS });

        await act(async () => pending.resolve({ ok: false, error: { code: 'network_error' } }));

        expect(patchTask).not.toHaveBeenCalled();
        expect(result.current.notice).toBeNull();
    });

    describe('confirmation callback (DTT-204)', () => {
        it('reports a pin once Chronos confirms it', async () => {
            setPinned.mockResolvedValue({ ok: true, taskId: 1, pinnedToday: true });
            const onConfirmed = vi.fn();
            const { result } = setup({ onConfirmed });

            await act(async () => result.current.setPinned(1, true));

            expect(onConfirmed).toHaveBeenCalledTimes(1);
            expect(onConfirmed).toHaveBeenCalledWith(1, true);
        });

        it('reports an unpin once Chronos confirms it', async () => {
            setPinned.mockResolvedValue({ ok: true, taskId: 2, pinnedToday: false });
            const onConfirmed = vi.fn();
            const { result } = setup({ onConfirmed });

            await act(async () => result.current.setPinned(2, false));

            expect(onConfirmed).toHaveBeenCalledWith(2, false);
        });

        it('reports nothing when the change fails', async () => {
            setPinned.mockResolvedValue({ ok: false, error: { code: 'network_error' } });
            const onConfirmed = vi.fn();
            const { result } = setup({ onConfirmed });

            await act(async () => result.current.setPinned(1, true));

            expect(onConfirmed).not.toHaveBeenCalled();
        });

        it('reports only the settled state after rapid clicks', async () => {
            const first = deferred();
            setPinned.mockReturnValueOnce(first.promise);
            const onConfirmed = vi.fn();
            const { result } = setup({ onConfirmed });

            act(() => result.current.setPinned(1, true));
            act(() => result.current.setPinned(1, false));
            act(() => result.current.setPinned(1, true));

            await act(async () => first.resolve({ ok: true, taskId: 1, pinnedToday: true }));

            expect(onConfirmed).toHaveBeenCalledTimes(1);
            expect(onConfirmed).toHaveBeenCalledWith(1, true);
        });

        it('reports nothing when rapid clicks settle back where they started', async () => {
            const first = deferred();
            const second = deferred();
            setPinned.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
            const onConfirmed = vi.fn();
            const { result } = setup({ onConfirmed });

            act(() => result.current.setPinned(1, true));
            act(() => result.current.setPinned(1, false));

            await act(async () => first.resolve({ ok: true, taskId: 1, pinnedToday: true }));
            await act(async () => second.resolve({ ok: true, taskId: 1, pinnedToday: false }));

            expect(onConfirmed).not.toHaveBeenCalled();
        });
    });
});
