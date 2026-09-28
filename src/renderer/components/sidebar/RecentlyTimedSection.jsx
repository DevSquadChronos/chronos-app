import { useEffect, useRef, useState } from 'react';
import { getRecentlyTimedTasks, groupTasksByProject } from '@/renderer/lib/task-grouping';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import ProjectNode from './ProjectNode';

export default function RecentlyTimedSection() {
    const { taskList, taskSelection } = useTimerWorkspace();
    const { selectedItem, trackedTaskId, autoExpandProjectId, selectRecentlyTimedTask } =
        taskSelection;
    const { tasks, searchTerm, dailyMs } = taskList;
    const isSelected = selectedItem?.section === 'recently-timed';
    const selectedTaskId = isSelected ? selectedItem.taskId : null;
    const sectionAutoExpandProjectId = isSelected ? autoExpandProjectId : null;

    const recent = getRecentlyTimedTasks(tasks);
    const projects = groupTasksByProject(recent);

    const [expandedProjectId, setExpandedProjectId] = useState(null);
    const hasAutoExpandedRef = useRef(false);

    useEffect(() => {
        if (sectionAutoExpandProjectId !== null) {
            hasAutoExpandedRef.current = true;
            setExpandedProjectId(sectionAutoExpandProjectId);
            return;
        }

        if (hasAutoExpandedRef.current || projects.length === 0) return;

        hasAutoExpandedRef.current = true;
        setExpandedProjectId(projects[0].id);
    }, [sectionAutoExpandProjectId, projects.length]);

    if (searchTerm || recent.length === 0) return null;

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
                    onSelectTask={selectRecentlyTimedTask}
                />
            ))}
        </div>
    );
}
