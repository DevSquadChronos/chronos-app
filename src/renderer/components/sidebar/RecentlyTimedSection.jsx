import { useState } from 'react';
import { groupTasksByProject } from '@/screens/task-grouping';
import ProjectNode from './ProjectNode';

const MAX_ITEMS = 5;

export default function RecentlyTimedSection({
    tasks,
    selectedTaskId,
    trackedTaskId,
    dailyMs,
    onSelectTask
}) {
    const [collapsedProjectIds, setCollapsedProjectIds] = useState(() => new Set());

    const recent = tasks
        .filter((task) => task.lastTrackedAt)
        .sort((a, b) => b.lastTrackedAt.localeCompare(a.lastTrackedAt))
        .slice(0, MAX_ITEMS);

    if (recent.length === 0) return null;

    const projects = groupTasksByProject(recent);

    function toggleExpand(projectId) {
        setCollapsedProjectIds((current) => {
            const next = new Set(current);

            if (next.has(projectId)) {
                next.delete(projectId);
            } else {
                next.add(projectId);
            }

            return next;
        });
    }

    return (
        <div className="flex flex-col gap-1 pl-3 pb-3">
            <h2 className="px-3 py-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">
                Recently Timed
            </h2>

            {projects.map((project) => (
                <ProjectNode
                    key={project.id}
                    project={project}
                    isExpanded={!collapsedProjectIds.has(project.id)}
                    onToggleExpand={toggleExpand}
                    selectedTaskId={selectedTaskId}
                    trackedTaskId={trackedTaskId}
                    dailyMs={dailyMs}
                    onSelectTask={onSelectTask}
                />
            ))}
        </div>
    );
}
