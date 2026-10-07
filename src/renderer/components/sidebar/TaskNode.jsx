import { memo, useEffect, useRef } from 'react';
import { cn, formatDurationShort, formatElapsed } from '@/renderer/lib/utils';

const TaskNode = memo(function TaskNode({ task, selected, tracked, running, dailyMs, onSelect }) {
    const daily = running ? formatElapsed(dailyMs) : formatDurationShort(dailyMs);
    const buttonRef = useRef(null);

    useEffect(() => {
        if (!selected) return;

        const activeElement = document.activeElement;
        const isTyping =
            activeElement?.tagName === 'INPUT' ||
            activeElement?.tagName === 'TEXTAREA' ||
            activeElement?.isContentEditable;

        if (isTyping) return;

        buttonRef.current?.focus();
        buttonRef.current?.scrollIntoView({ block: 'nearest' });
    }, [selected]);

    return (
        <button
            ref={buttonRef}
            type="button"
            tabIndex={selected ? 0 : -1}
            aria-pressed={selected}
            data-tracked={tracked ? 'true' : undefined}
            onClick={() => onSelect(task)}
            className={cn(
                'flex h-8 w-full items-center justify-between gap-1.5 rounded px-2 pl-4 text-left text-xs transition-colors outline-none hover:bg-indigo-50 focus-visible:bg-indigo-50 dark:hover:bg-indigo-400/20 dark:focus-visible:bg-indigo-400/20',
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
