import { useEffect, useRef, useState } from 'react';
import { getRecentlyTimedTasks, groupTasksByProject } from '@/screens/task-grouping';
import ProjectNode from './ProjectNode';

export default function RecentlyTimedSection({
    tasks,
    selectedTaskId,
    trackedTaskId,
    dailyMs,
    onSelectTask,
    autoExpandProjectId = null
}) {
    const recent = getRecentlyTimedTasks(tasks);
    const projects = groupTasksByProject(recent);

    const [expandedProjectId, setExpandedProjectId] = useState(null);
    const hasAutoExpandedRef = useRef(false);

    useEffect(() => {
        if (autoExpandProjectId !== null) {
            hasAutoExpandedRef.current = true;
            setExpandedProjectId(autoExpandProjectId);
            return;
        }

        if (hasAutoExpandedRef.current || projects.length === 0) return;

        hasAutoExpandedRef.current = true;
        setExpandedProjectId(projects[0].id);
    }, [autoExpandProjectId, projects.length]);

    if (recent.length === 0) return null;

    function toggleExpand(projectId) {
        setExpandedProjectId((current) => (current === projectId ? null : projectId));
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
