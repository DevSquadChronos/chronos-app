import { useCallback, useRef, useState } from 'react';

const IDLE = { draggingTaskId: null, target: null };

export default function useTodayDrag({ enabled, isPinned, onMove, onPinAt }) {
    const [state, setState] = useState(IDLE);
    const stateRef = useRef(IDLE);

    const update = useCallback((next) => {
        stateRef.current = next;
        setState(next);
    }, []);

    const start = useCallback(
        (taskId) => {
            if (!enabled) {
                return;
            }

            update({ draggingTaskId: taskId, target: null });
        },
        [enabled, update]
    );

    const hover = useCallback(
        (target) => {
            const current = stateRef.current;

            if (current.draggingTaskId === null) {
                return;
            }

            if (
                current.target?.taskId === target.taskId &&
                current.target?.position === target.position
            ) {
                return;
            }

            update({ ...current, target });
        },
        [update]
    );

    const end = useCallback(() => update(IDLE), [update]);

    const drop = useCallback(() => {
        const { draggingTaskId, target } = stateRef.current;

        update(IDLE);

        if (draggingTaskId === null || !target || target.taskId === draggingTaskId) {
            return;
        }

        if (isPinned(draggingTaskId)) {
            onMove(draggingTaskId, target);
        } else {
            onPinAt(draggingTaskId, target);
        }
    }, [isPinned, onMove, onPinAt, update]);

    return {
        enabled,
        draggingTaskId: state.draggingTaskId,
        target: state.target,
        start,
        hover,
        drop,
        end
    };
}
