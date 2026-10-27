import { Pin, Plus } from 'lucide-react';
import { formatDurationShort } from '@/renderer/lib/utils';
import { formatElapsedCompact } from '@/helpers/duration';
import { formatTimeboxMinutes } from '@/helpers/timebox';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import RecentTaskRow from './RecentTaskRow';
import SectionHeading from './SectionHeading';

const MIN_SHOWN_MS = 60_000;

function NewTaskButton({ onClick }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex shrink-0 items-center gap-1 text-xs font-semibold tracking-wide text-indigo-600 uppercase transition-colors hover:text-indigo-700 dark:text-indigo-300 dark:hover:text-indigo-200"
        >
            <Plus className="size-3" aria-hidden="true" />
            New task
        </button>
    );
}

function headingMeta(pinnedCount, totalMs) {
    if (pinnedCount === 0) return undefined;

    const parts = [`${pinnedCount} pinned`];

    if (totalMs >= MIN_SHOWN_MS) parts.push(formatDurationShort(totalMs));

    return `· ${parts.join(' · ')}`;
}

export default function TodaySection() {
    const { taskList, taskSelection, todayPlan, newTask, timebox } = useTimerWorkspace();
    const { searchTerm, dailyMs } = taskList;
    const { selectedItem, trackedTaskId, selectTodayTask } = taskSelection;
    const { tasks, pinnedCount, totalMs, isPinned, togglePin, notice, drag } = todayPlan;
    const isDragging = drag.draggingTaskId !== null;
    const selectedTaskId = selectedItem?.section === 'today' ? selectedItem.taskId : null;

    if (searchTerm && tasks.length === 0) return null;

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
            const tracked = usedMs >= MIN_SHOWN_MS ? formatDurationShort(usedMs) : '—';

            return `${tracked} / ${formatTimeboxMinutes(task.timebox.limitSeconds / 60)}`;
        }

        if (task.id === trackedTaskId) return formatElapsedCompact(daily);

        return daily >= MIN_SHOWN_MS ? formatDurationShort(daily) : '—';
    }

    return (
        <div className="flex flex-col gap-1 px-3 pb-3">
            <SectionHeading
                title="Today"
                meta={headingMeta(pinnedCount, totalMs)}
                action={<NewTaskButton onClick={() => newTask.openNewTask()} />}
            />

            {notice && (
                <p role="status" className="px-3 text-xs text-red-600 dark:text-red-400">
                    {notice}
                </p>
            )}

            {tasks.length === 0 ? (
                <div
                    onDragOver={isDragging ? handleEmptyDragOver : undefined}
                    onDrop={isDragging ? handleEmptyDrop : undefined}
                    className="relative mx-1 mt-1 flex flex-col items-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-5 text-center dark:border-slate-600"
                >
                    {drag.target?.taskId === 'empty' && (
                        <span
                            data-testid="today-drop-outline"
                            className="pointer-events-none absolute -inset-px rounded-lg ring-2 ring-indigo-500"
                        />
                    )}
                    <span className="flex size-8 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-400/20 dark:text-indigo-300">
                        <Pin className="size-4" aria-hidden="true" />
                    </span>
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-100">
                        Pin an item to plan it
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Pin or drag tasks here for the rest of today. You can start any task without
                        planning it.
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
