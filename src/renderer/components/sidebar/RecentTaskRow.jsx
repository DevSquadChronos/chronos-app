import { memo, useRef } from 'react';
import { taskLabel } from '@/helpers/task-label';
import { cn } from '@/renderer/lib/utils';
import useFocusWhenSelected from '@/renderer/hooks/use-focus-when-selected';
import PinButton from './PinButton';
import RowDragDecor from './RowDragDecor';

const RecentTaskRow = memo(function RecentTaskRow({
    task,
    selected,
    tracked,
    timeLabel,
    relativeDay,
    strong = false,
    rowId,
    pinned = false,
    draggable = false,
    dragging = false,
    dropIndicator = null,
    onSelect,
    onTogglePin,
    onDragStart,
    onDragOver,
    onDrop,
    onDragEnd
}) {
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

    function handleDragOver(event) {
        event.preventDefault();

        const rect = event.currentTarget.getBoundingClientRect();

        onDragOver(task, event.clientY < rect.top + rect.height / 2 ? 'before' : 'after');
    }

    function handleDrop(event) {
        event.preventDefault();
        onDrop?.();
    }

    return (
        <div
            data-row-id={rowId}
            draggable={draggable || undefined}
            onDragStart={draggable ? handleDragStart : undefined}
            onDragEnd={draggable ? onDragEnd : undefined}
            onDragOver={onDragOver ? handleDragOver : undefined}
            onDrop={onDragOver ? handleDrop : undefined}
            className="group relative flex items-center gap-1"
        >
            <RowDragDecor draggable={draggable} dragging={dragging} dropIndicator={dropIndicator} />

            <button
                ref={buttonRef}
                type="button"
                tabIndex={selected ? 0 : -1}
                aria-pressed={selected}
                data-tracked={tracked ? 'true' : undefined}
                title={`${taskLabel(task)} · ${task.project.name}`}
                onClick={() => onSelect(task)}
                className={cn(
                    'flex min-w-0 flex-1 items-center justify-between gap-2 rounded px-2 py-1.5 text-left transition-colors outline-none hover:bg-indigo-50 focus-visible:bg-indigo-50 dark:hover:bg-indigo-400/20 dark:focus-visible:bg-indigo-400/20',
                    tracked && 'bg-emerald-50 dark:bg-emerald-400/10',
                    selected && !tracked && 'bg-indigo-50 dark:bg-indigo-400/20'
                )}
            >
                <span className="flex min-w-0 flex-col">
                    <span
                        className={cn(
                            'truncate text-sm',
                            selected || strong
                                ? 'font-medium text-slate-800 dark:text-slate-100'
                                : 'text-slate-700 dark:text-slate-200'
                        )}
                    >
                        {taskLabel(task)}
                    </span>
                    <span className="truncate text-xs text-slate-400 dark:text-slate-500">
                        {task.project.name}
                    </span>
                </span>

                {tracked ? (
                    <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                        <span
                            data-testid="live-dot"
                            className="size-1.5 rounded-full bg-emerald-500"
                            aria-hidden="true"
                        />
                        {timeLabel}
                    </span>
                ) : (
                    <span className="flex shrink-0 flex-col items-end text-xs">
                        <span
                            className={cn(
                                'font-medium tabular-nums',
                                strong
                                    ? 'text-slate-700 dark:text-slate-200'
                                    : 'text-slate-600 dark:text-slate-300'
                            )}
                        >
                            {timeLabel}
                        </span>
                        {relativeDay && (
                            <span className="text-slate-400 dark:text-slate-500">
                                {relativeDay}
                            </span>
                        )}
                    </span>
                )}
            </button>

            <PinButton
                pinned={pinned}
                label={pinned ? `Unpin ${task.title}` : `Pin to today: ${task.title}`}
                onToggle={() => onTogglePin?.(task)}
            />
        </div>
    );
});

export default RecentTaskRow;
