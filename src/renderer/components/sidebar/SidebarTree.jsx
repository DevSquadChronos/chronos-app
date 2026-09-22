import { useEffect, useState } from 'react';
import { LOAD_STATUS } from '@/lib/status';
import { Button } from '@/components/ui/button.jsx';
import { TASKS_ERROR_CODE } from '../../../contracts/organizations';
import ProjectNode from './ProjectNode';

function SidebarMessage({ children }) {
    return <p className="px-6 py-4 text-sm text-muted-foreground">{children}</p>;
}

export default function SidebarTree({
    status,
    errorCode = null,
    projects,
    searchTerm = '',
    autoExpandProjectId = null,
    selectedTaskId,
    trackedTaskId,
    dailyMs,
    onSelectTask,
    onRetry
}) {
    const [expandedProjectId, setExpandedProjectId] = useState(null);

    useEffect(() => {
        if (autoExpandProjectId === null) return;

        setExpandedProjectId(autoExpandProjectId);
    }, [autoExpandProjectId]);

    function isProjectExpanded(project) {
        if (searchTerm) return true;

        return project.id === expandedProjectId;
    }

    function toggleExpand(projectId) {
        setExpandedProjectId((current) => (current === projectId ? null : projectId));
    }

    if (status === LOAD_STATUS.LOADING) {
        return <SidebarMessage>Loading projects…</SidebarMessage>;
    }

    if (status === LOAD_STATUS.EMPTY) {
        return (
            <SidebarMessage>
                You are not on any project with tasks yet. Contact your Product Manager or Owner to
                get access.
            </SidebarMessage>
        );
    }

    if (status === LOAD_STATUS.ERROR && errorCode === TASKS_ERROR_CODE.FORBIDDEN) {
        return <SidebarMessage>You no longer have access to this organization.</SidebarMessage>;
    }

    if (status === LOAD_STATUS.ERROR) {
        return (
            <div className="flex flex-col items-start gap-2 px-6 py-4">
                <p className="text-sm text-muted-foreground">
                    We couldn&apos;t load your projects.
                </p>
                <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                    Try again
                </Button>
            </div>
        );
    }

    if (searchTerm && projects.length === 0) {
        return <SidebarMessage>No results match “{searchTerm}”.</SidebarMessage>;
    }

    return (
        <div className="flex flex-col gap-1 px-3 pb-3">
            <h2 className="px-3 py-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">
                Projects
            </h2>

            {projects.map((project) => (
                <ProjectNode
                    key={project.id}
                    project={project}
                    isExpanded={isProjectExpanded(project)}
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
