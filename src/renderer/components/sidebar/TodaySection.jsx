import { Pin, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatTimeboxMinutes } from '@/helpers/timebox';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { formatDurationShort, formatTaskTime } from '@/renderer/lib/utils';
import RecentTaskRow from './RecentTaskRow';
import SectionHeading from './SectionHeading';

function NewTaskButton({ onClick }) {
    const { t } = useTranslation();

    return (
        <button
            type="button"
            onClick={onClick}
            className="flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-bold text-brand-thistle transition-colors outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-brand-electric"
        >
            <Plus className="size-3.5" aria-hidden="true" />
            {t('New task')}
        </button>
    );
}

function headingMeta(t, pinnedCount, totalMs) {
    if (pinnedCount === 0) {
        return undefined;
    }

    const parts = [t('{{count}} pinned', { count: pinnedCount })];

    if (totalMs > 0) {
        parts.push(formatDurationShort(totalMs));
    }

    return `· ${parts.join(' · ')}`;
}

export default function TodaySection() {
    const { t } = useTranslation();
    const { taskList, taskSelection, todayPlan, newTask, timebox } = useTimerWorkspace();
    const { searchTerm, dailyMs } = taskList;
    const { selectedItem, trackedTaskId, runningTaskId, selectTodayTask } = taskSelection;
    const { tasks, pinnedCount, totalMs, isPinned, togglePin, notice, drag } = todayPlan;
    const isDragging = drag.draggingTaskId !== null;
    const selectedTaskId = selectedItem?.section === 'today' ? selectedItem.taskId : null;

    if (searchTerm && tasks.length === 0) {
        return null;
    }

    function handleEmptyDragOver(event) {
        event.preventDefault();
        drag.hoverEmpty();
    }

    function handleEmptyDrop(event) {
        event.preventDefault();
        drag.drop();
    }

    function timeLabelFor(task) {
        const daily = dailyMs[task.id] ?? 0;

        if (task.timebox) {
            const usedMs = timebox.usedMs(task);
            const tracked = formatDurationShort(usedMs) || '0m';

            return `${tracked} / ${formatTimeboxMinutes(task.timebox.limitSeconds / 60)}`;
        }

        return formatTaskTime(daily, task.id === runningTaskId);
    }

    return (
        <div className="flex flex-col gap-1 px-3 pb-3">
            <SectionHeading
                title={t('Today')}
                meta={headingMeta(t, pinnedCount, totalMs)}
                action={<NewTaskButton onClick={() => newTask.openNewTask()} />}
            />

            {notice && (
                <p role="status" className="px-3 text-xs text-danger-ink">
                    {notice}
                </p>
            )}

            {tasks.length === 0 ? (
                <div
                    onDragOver={isDragging ? handleEmptyDragOver : undefined}
                    onDrop={isDragging ? handleEmptyDrop : undefined}
                    className="relative mx-1 mt-1 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-sidenav-field-border px-4 py-5 text-center"
                >
                    {drag.target?.taskId === 'empty' && (
                        <span
                            data-testid="today-drop-outline"
                            className="pointer-events-none absolute -inset-px rounded-2xl ring-2 ring-brand-electric"
                        />
                    )}
                    <span className="flex size-9 items-center justify-center rounded-full bg-white/[0.08] text-brand-thistle">
                        <Pin className="size-4" aria-hidden="true" />
                    </span>
                    <p className="text-sm font-bold text-sidenav-text">
                        {t('Pin an item to plan it')}
                    </p>
                    <p className="text-xs text-sidenav-text-faint">
                        {t(
                            'Pin or drag tasks here for the rest of today. You can start any task without planning it.'
                        )}
                    </p>
                </div>
            ) : (
                tasks.map((task) => (
                    <RecentTaskRow
                        key={task.id}
                        task={task}
                        rowId={`today:${task.id}`}
                        strong
                        selected={task.id === selectedTaskId}
                        tracked={task.id === trackedTaskId}
                        timeLabel={timeLabelFor(task)}
                        pinned={isPinned(task.id)}
                        draggable={drag.enabled}
                        dragging={drag.draggingTaskId === task.id}
                        dropIndicator={
                            drag.target?.taskId === task.id ? drag.target.position : null
                        }
                        onSelect={selectTodayTask}
                        onTogglePin={togglePin}
                        onDragStart={drag.startTask}
                        onDragOver={isDragging ? drag.hoverTask : undefined}
                        onDrop={drag.drop}
                        onDragEnd={drag.end}
                    />
                ))
            )}
        </div>
    );
}
