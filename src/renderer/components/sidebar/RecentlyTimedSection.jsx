import { useEffect, useRef, useState } from 'react';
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
    const recent = tasks
        .filter((task) => task.lastTrackedAt)
        .sort((a, b) => b.lastTrackedAt.localeCompare(a.lastTrackedAt))
        .slice(0, MAX_ITEMS);

    const projects = groupTasksByProject(recent);

    const [expandedProjectId, setExpandedProjectId] = useState(null);
    const hasAutoExpandedRef = useRef(false);

    useEffect(() => {
        if (hasAutoExpandedRef.current || projects.length === 0) return;

        hasAutoExpandedRef.current = true;
        setExpandedProjectId(projects[0].id);
    }, [projects.length]);

    if (recent.length === 0) return null;

    function toggleExpand(projectId) {
        setExpandedProjectId((current) => (current === projectId ? null : projectId));
    }

    return (
        <div className="flex flex-col gap-1 px-3 pb-3">
            <h2 className="px-3 py-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">
                Recently Timed
            </h2>

            {projects.map((project) => (
                <ProjectNode
                    key={project.id}
                    project={project}
                    isExpanded={project.id === expandedProjectId}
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
