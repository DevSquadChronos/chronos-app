import { memo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { taskLabel } from '@/helpers/task-label';
import useFocusWhenSelected from '@/renderer/hooks/use-focus-when-selected';
import { cn } from '@/renderer/lib/utils';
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
    const { t } = useTranslation();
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
            className={cn('group relative flex items-center gap-1', dragging && 'opacity-50')}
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
                    'relative flex min-h-[52px] min-w-0 flex-1 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors outline-none hover:bg-white/[0.08] focus-visible:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-brand-electric/60',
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

                <span className="flex min-w-0 flex-col">
                    <span
                        className={cn(
                            'truncate text-[13px] text-sidenav-text',
                            tracked
                                ? 'font-bold text-white'
                                : (selected || strong) && 'font-semibold'
                        )}
                    >
                        {taskLabel(task)}
                    </span>
                    <span className="truncate text-xs text-sidenav-text-faint">
                        {task.project.name}
                    </span>
                </span>

                {tracked ? (
                    <span className="flex shrink-0 items-center gap-1.5 font-mono text-xs font-semibold text-brand-electric tabular-nums">
                        <span
                            data-testid="live-dot"
                            className="size-1.5 rounded-full bg-brand-electric motion-safe:animate-pulse"
                            aria-hidden="true"
                        />
                        {timeLabel}
                    </span>
                ) : (
                    <span className="flex shrink-0 flex-col items-end">
                        <span className="min-h-4 font-mono text-xs font-medium text-sidenav-text-muted tabular-nums">
                            {timeLabel}
                        </span>
                        {relativeDay && (
                            <span className="text-[11px] font-semibold tracking-[0.06em] text-sidenav-text-eyebrow uppercase">
                                {relativeDay}
                            </span>
                        )}
                    </span>
                )}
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

export default RecentTaskRow;
