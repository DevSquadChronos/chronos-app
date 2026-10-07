import { useEffect, useRef } from 'react';
import { getRecentlyTimedTasks, groupTasksByProject } from '@/renderer/lib/task-grouping';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import useExpandedProjects from '@/renderer/hooks/use-expanded-projects';
import ProjectNode from './ProjectNode';

export default function RecentlyTimedSection() {
    const { taskList, taskSelection } = useTimerWorkspace();
    const {
        selectedItem,
        trackedTaskId,
        runningTaskId,
        autoExpandProjectId,
        selectRecentlyTimedTask
    } = taskSelection;
    const { tasks, searchTerm, dailyMs } = taskList;
    const isSelected = selectedItem?.section === 'recently-timed';
    const selectedTaskId = isSelected ? selectedItem.taskId : null;
    const sectionAutoExpandProjectId = isSelected ? autoExpandProjectId : null;

    const recent = getRecentlyTimedTasks(tasks);
    const projects = groupTasksByProject(recent);

    const { isExpanded, toggle, expand } = useExpandedProjects();
    const hasAutoExpandedRef = useRef(false);

    useEffect(() => {
        if (sectionAutoExpandProjectId !== null) {
            hasAutoExpandedRef.current = true;
            expand(sectionAutoExpandProjectId);
            return;
        }

        if (hasAutoExpandedRef.current || projects.length === 0) return;

        hasAutoExpandedRef.current = true;
        expand(projects[0].id);
    }, [sectionAutoExpandProjectId, selectedTaskId, projects.length, expand]);

    if (searchTerm || recent.length === 0) return null;

    return (
        <div className="flex flex-col gap-1 px-3 pb-3">
            <h2 className="px-3 py-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">
                Recently Timed
            </h2>

            {projects.map((project) => (
                <ProjectNode
                    key={project.id}
                    project={project}
                    isExpanded={isExpanded(project.id)}
                    onToggleExpand={toggle}
                    selectedTaskId={selectedTaskId}
                    trackedTaskId={trackedTaskId}
                    runningTaskId={runningTaskId}
                    dailyMs={dailyMs}
                    onSelectTask={selectRecentlyTimedTask}
                />
            ))}
        </div>
    );
}
