import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import useTodayDrag from '@/renderer/hooks/use-today-drag';

function setup({ enabled = true, pinned = [1, 2] } = {}) {
    const onMove = vi.fn();
    const onPinAt = vi.fn();
    const hook = renderHook(
        (props) =>
            useTodayDrag({
                enabled: props.enabled,
                isPinned: (id) => pinned.includes(id),
                onMove,
                onPinAt
            }),
        { initialProps: { enabled } }
    );

    return { ...hook, onMove, onPinAt };
}

describe('useTodayDrag', () => {
    afterEach(cleanup);

    it('starts a drag', () => {
        const { result } = setup();

        act(() => result.current.start(3));

        expect(result.current.draggingTaskId).toBe(3);
        expect(result.current.target).toBeNull();
    });

    it('ignores a start while disabled (search)', () => {
        const { result } = setup({ enabled: false });

        act(() => result.current.start(3));

        expect(result.current.draggingTaskId).toBeNull();
    });

    it('ignores hovering when nothing is being dragged', () => {
        const { result } = setup();

        act(() => result.current.hover({ taskId: 1, position: 'before' }));

        expect(result.current.target).toBeNull();
    });

    it('only updates the target when it changes', () => {
        const { result } = setup();

        act(() => result.current.start(3));
        act(() => result.current.hover({ taskId: 1, position: 'before' }));
        const first = result.current.target;
        act(() => result.current.hover({ taskId: 1, position: 'before' }));

        expect(result.current.target).toBe(first);

        act(() => result.current.hover({ taskId: 1, position: 'after' }));

        expect(result.current.target).toEqual({ taskId: 1, position: 'after' });
    });

    it('moves a pinned task to the marked spot', () => {
        const { result, onMove, onPinAt } = setup();

        act(() => result.current.start(2));
        act(() => result.current.hover({ taskId: 1, position: 'before' }));
        act(() => result.current.drop());

        expect(onMove).toHaveBeenCalledWith(2, { taskId: 1, position: 'before' });
        expect(onPinAt).not.toHaveBeenCalled();
        expect(result.current.draggingTaskId).toBeNull();
        expect(result.current.target).toBeNull();
    });

    it('pins a task that is not pinned at the marked spot', () => {
        const { result, onMove, onPinAt } = setup();

        act(() => result.current.start(3));
        act(() => result.current.hover({ taskId: 'empty', position: 'after' }));
        act(() => result.current.drop());

        expect(onPinAt).toHaveBeenCalledWith(3, { taskId: 'empty', position: 'after' });
        expect(onMove).not.toHaveBeenCalled();
    });

    it('does nothing when dropped on itself', () => {
        const { result, onMove, onPinAt } = setup();

        act(() => result.current.start(1));
        act(() => result.current.hover({ taskId: 1, position: 'after' }));
        act(() => result.current.drop());

        expect(onMove).not.toHaveBeenCalled();
        expect(onPinAt).not.toHaveBeenCalled();
    });

    it('does nothing when dropped with no target', () => {
        const { result, onMove, onPinAt } = setup();

        act(() => result.current.start(3));
        act(() => result.current.drop());

        expect(onMove).not.toHaveBeenCalled();
        expect(onPinAt).not.toHaveBeenCalled();
    });

    it('clears everything when the drag ends (Escape, drop elsewhere)', () => {
        const { result, onMove, onPinAt } = setup();

        act(() => result.current.start(3));
        act(() => result.current.hover({ taskId: 1, position: 'before' }));
        act(() => result.current.end());

        expect(result.current.draggingTaskId).toBeNull();
        expect(result.current.target).toBeNull();
        expect(onMove).not.toHaveBeenCalled();
        expect(onPinAt).not.toHaveBeenCalled();
    });
});
