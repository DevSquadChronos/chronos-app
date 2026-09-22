import TaskNode from './TaskNode';

const MAX_ITEMS = 5;

export default function RecentlyTimedSection({
    tasks,
    selectedTaskId,
    trackedTaskId,
    dailyMs,
    onSelectTask
}) {
    const recent = tasks
        .filter((task) => task.lastTrackedAt)
        .sort((a, b) => b.lastTrackedAt.localeCompare(a.lastTrackedAt))
        .slice(0, MAX_ITEMS);

    if (recent.length === 0) return null;

    return (
        <div className="flex flex-col gap-1 px-3 pt-2 pb-1">
            <h2 className="px-3 py-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">
                Recently Timed
            </h2>

            {recent.map((task) => (
                <TaskNode
                    key={task.id}
                    task={task}
                    selected={task.id === selectedTaskId}
                    tracked={task.id === trackedTaskId}
                    dailyMs={dailyMs[task.id] ?? 0}
                    projectLabel={task.project.name}
                    onSelect={onSelectTask}
                />
            ))}
        </div>
    );
}
