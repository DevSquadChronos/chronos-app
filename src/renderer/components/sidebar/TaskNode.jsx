import { memo, useRef } from 'react';
import { taskLabel } from '@/helpers/task-label';
import { cn, formatDurationShort, formatElapsed } from '@/renderer/lib/utils';
import useFocusWhenSelected from '@/renderer/hooks/use-focus-when-selected';
import PinButton from './PinButton';
import RowDragDecor from './RowDragDecor';

const TaskNode = memo(function TaskNode({
    task,
    selected,
    tracked,
    running,
    dailyMs,
    rowId,
    pinned = false,
    draggable = false,
    dragging = false,
    onSelect,
    onTogglePin,
    onDragStart,
    onDragEnd
}) {
    const daily = running ? formatElapsed(dailyMs) : formatDurationShort(dailyMs);
    const buttonRef = useRef(null);

    useFocusWhenSelected(buttonRef, selected);

    function handleDragStart(event) {
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';

            try {
                event.dataTransfer.setData('text/plain', String(task.id));
            } catch {}
        }

        onDragStart?.(task);
    }

    return (
        <div
            data-row-id={rowId}
            draggable={draggable || undefined}
            onDragStart={draggable ? handleDragStart : undefined}
            onDragEnd={draggable ? onDragEnd : undefined}
            className="group relative flex items-center gap-1"
        >
            <RowDragDecor draggable={draggable} dragging={dragging} />

            <button
                ref={buttonRef}
                type="button"
                tabIndex={selected ? 0 : -1}
                aria-pressed={selected}
                data-tracked={tracked ? 'true' : undefined}
                onClick={() => onSelect(task)}
                className={cn(
                    'flex h-8 min-w-0 flex-1 items-center justify-between gap-1.5 rounded px-2 pl-4 text-left text-xs transition-colors outline-none hover:bg-indigo-50 focus-visible:bg-indigo-50 dark:hover:bg-indigo-400/20 dark:focus-visible:bg-indigo-400/20',
                    selected && 'bg-indigo-50 dark:bg-indigo-400/20'
                )}
            >
                <span
                    className={cn(
                        'truncate',
                        selected
                            ? 'font-medium text-slate-700 dark:text-slate-100'
                            : 'font-normal text-slate-600 dark:text-slate-300'
                    )}
                >
                    {taskLabel(task)}
                </span>

                <span className="flex shrink-0 items-center gap-2">
                    {daily && (
                        <span
                            className={cn(
                                'font-medium tabular-nums',
                                tracked
                                    ? 'text-indigo-600 dark:text-indigo-300'
                                    : selected
                                      ? 'text-indigo-400'
                                      : 'text-slate-400'
                            )}
                        >
                            {daily}
                        </span>
                    )}
                </span>
            </button>

            <PinButton
                pinned={pinned}
                label={pinned ? `Unpin ${task.title}` : `Pin to today: ${task.title}`}
                onToggle={() => onTogglePin?.(task)}
            />
        </div>
    );
});

export default TaskNode;
