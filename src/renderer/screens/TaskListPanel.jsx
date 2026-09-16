import { memo } from 'react';
import { cn, formatDurationShort, formatElapsed } from '@/lib/utils';
import { LOAD_STATUS } from '@/lib/status';

const TaskItem = memo(function TaskItem({
    task,
    selected,
    tracked,
    dailyMs,
    projectLabel,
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
                'flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent',
                selected && 'bg-accent',
                tracked && 'text-primary'
            )}
        >
            <span className="truncate">{task.title}</span>

            <span className="flex shrink-0 items-center gap-2">
                {projectLabel && (
                    <span className="rounded-full border border-border px-2 py-0.5 text-xs font-normal text-muted-foreground">
                        {projectLabel}
                    </span>
                )}

                {daily && (
                    <span
                        className={cn(
                            'text-xs font-normal tabular-nums',
                            tracked
                                ? 'rounded-md bg-primary px-2 py-0.5 font-medium text-primary-foreground'
                                : 'text-muted-foreground'
                        )}
                    >
                        {daily}
                    </span>
                )}
            </span>
        </button>
    );
});

export default function TaskListPanel({
    status,
    project = null,
    tasks = [],
    searchTerm = '',
    listedProjectIds = null,
    dailyMs = {},
    trackedTaskId = null,
    selectedTaskId = null,
    onSelectTask
}) {
    if (status !== LOAD_STATUS.READY) {
        return <section className="min-w-0 flex-1 overflow-y-auto" />;
    }

    if (!searchTerm && !project) {
        return (
            <section className="min-w-0 flex-1 overflow-y-auto p-4">
                <p className="text-sm text-muted-foreground">Select a project to see its tasks.</p>
            </section>
        );
    }

    const projectLabelFor = (task) =>
        searchTerm && listedProjectIds && !listedProjectIds.has(task.project.id)
            ? task.project.name
            : null;

    return (
        <section className="flex min-w-0 flex-1 flex-col overflow-y-auto">
            <div className="flex items-center justify-between gap-2 px-6 py-3">
                <h2 className="truncate text-sm font-semibold text-card-foreground">
                    {searchTerm ? 'Matching tasks' : project.name}
                </h2>

                {tasks.length > 0 && (
                    <span className="shrink-0 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground tabular-nums">
                        {tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}
                    </span>
                )}
            </div>

            {tasks.length === 0 ? (
                <p className="px-6 pb-4 text-sm text-muted-foreground">
                    No task matches “{searchTerm}”.
                </p>
            ) : (
                <div className="flex flex-col gap-1 px-3 pb-3">
                    {tasks.map((task) => (
                        <TaskItem
                            key={task.id}
                            task={task}
                            selected={task.id === selectedTaskId}
                            tracked={task.id === trackedTaskId}
                            dailyMs={dailyMs[task.id] ?? 0}
                            projectLabel={projectLabelFor(task)}
                            onSelect={onSelectTask}
                        />
                    ))}
                </div>
            )}
        </section>
    );
}
