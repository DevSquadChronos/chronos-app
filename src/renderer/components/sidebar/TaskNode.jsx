import { memo } from 'react';
import { cn, formatDurationShort, formatElapsed } from '@/lib/utils';

const TaskNode = memo(function TaskNode({
    task,
    selected,
    tracked,
    dailyMs,
    projectLabel = null,
    onSelect
}) {
    const daily = tracked ? formatElapsed(dailyMs) : formatDurationShort(dailyMs);

    return (
        <button
            type="button"
            aria-pressed={selected}
            data-tracked={tracked ? 'true' : undefined}
            onClick={() => onSelect(task.id)}
            className={cn(
                'flex h-8 w-full items-center justify-between gap-1.5 rounded px-2 pl-4 text-left text-xs transition-colors hover:bg-indigo-50 dark:hover:bg-indigo-400/20',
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
                {task.title}
            </span>

            <span className="flex shrink-0 items-center gap-2">
                {projectLabel && (
                    <span className="rounded-full border border-border px-2 py-0.5 text-xs font-normal text-muted-foreground">
                        {projectLabel}
                    </span>
                )}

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
    );
});

export default TaskNode;
