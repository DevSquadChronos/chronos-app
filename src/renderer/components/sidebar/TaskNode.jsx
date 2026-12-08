import { memo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { taskLabel } from '@/helpers/task-label';
import useFocusWhenSelected from '@/renderer/hooks/use-focus-when-selected';
import { cn, formatTaskTime } from '@/renderer/lib/utils';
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
    const { t } = useTranslation();
    const daily = formatTaskTime(dailyMs, running);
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
            className={cn('group relative flex items-center gap-1', dragging && 'opacity-50')}
        >
            <RowDragDecor draggable={draggable} dragging={dragging} />

            <button
                ref={buttonRef}
                type="button"
                tabIndex={selected ? 0 : -1}
                aria-pressed={selected}
                data-tracked={tracked ? 'true' : undefined}
                onClick={() => onSelect(task)}
                title={task.title}
                className={cn(
                    'relative flex h-10 min-w-0 flex-1 items-center justify-between gap-1.5 rounded-xl px-3 text-left text-[13px] transition-colors outline-none hover:bg-white/[0.08] focus-visible:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-brand-electric/60',
                    tracked && 'bg-white/15 hover:bg-white/15',
                    selected && !tracked && 'bg-white/10'
                )}
            >
                {tracked && (
                    <span
                        aria-hidden="true"
                        className="absolute top-2 bottom-2 -left-3 w-[3px] rounded-r-full bg-brand-electric shadow-[0_0_10px_var(--color-brand-electric)]"
                    />
                )}

                <span
                    className={cn(
                        'truncate',
                        tracked
                            ? 'font-bold text-white'
                            : selected
                              ? 'font-semibold text-sidenav-text'
                              : 'text-sidenav-text-item'
                    )}
                >
                    {taskLabel(task)}
                </span>

                <span className="flex shrink-0 items-center gap-2">
                    {daily && (
                        <span
                            className={cn(
                                'flex items-center gap-1.5 font-mono text-xs tabular-nums',
                                tracked
                                    ? 'font-semibold text-brand-electric'
                                    : 'font-medium text-sidenav-text-faint'
                            )}
                        >
                            {tracked && (
                                <span
                                    aria-hidden="true"
                                    className="size-1.5 rounded-full bg-brand-electric motion-safe:animate-pulse"
                                />
                            )}
                            {daily}
                        </span>
                    )}
                </span>
            </button>

            <PinButton
                pinned={pinned}
                label={
                    pinned
                        ? t('Unpin {{title}}', { title: task.title })
                        : t('Pin to today: {{title}}', { title: task.title })
                }
                onToggle={() => onTogglePin?.(task)}
            />
        </div>
    );
});

export default TaskNode;
