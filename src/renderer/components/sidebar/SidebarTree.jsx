import { useEffect, useState } from 'react';
import { LOAD_STATUS } from '@/renderer/lib/status';
import { Button } from '@/renderer/components/ui/button.jsx';
import { Skeleton } from '@/renderer/components/ui/skeleton.jsx';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import ProjectNode from './ProjectNode';

function SidebarMessage({ children }) {
    return <p className="px-6 py-4 text-sm text-muted-foreground">{children}</p>;
}

function SidebarTreeSkeleton() {
    return (
        <div className="flex flex-col gap-1 px-3 pb-3" role="status" aria-label="Loading projects">
            <div className="flex h-8 items-center gap-2">
                <Skeleton className="h-4 w-24" />
            </div>
            <div className="flex h-8 items-center gap-2 pl-4">
                <Skeleton className="h-3.5 w-32" />
            </div>
            <div className="flex h-8 items-center gap-2 pl-4">
                <Skeleton className="h-3.5 w-28" />
            </div>
            <div className="flex h-8 items-center gap-2">
                <Skeleton className="h-4 w-20" />
            </div>
            <div className="flex h-8 items-center gap-2 pl-4">
                <Skeleton className="h-3.5 w-24" />
            </div>
        </div>
    );
}

export default function SidebarTree() {
    const { taskList, taskSelection } = useTimerWorkspace();
    const { selectedItem, trackedTaskId, autoExpandProjectId, selectTask } = taskSelection;
    const { status, error: errorCode, projects, searchTerm, dailyMs, retry: onRetry } = taskList;
    const isSelected = selectedItem?.section === 'projects';
    const selectedTaskId = isSelected ? selectedItem.taskId : null;
    const sectionAutoExpandProjectId = isSelected ? autoExpandProjectId : null;

    const [expandedProjectId, setExpandedProjectId] = useState(null);
    const [collapsedWhileSearching, setCollapsedWhileSearching] = useState({
        term: '',
        projectIds: []
    });
    const collapsedProjectIds =
        collapsedWhileSearching.term === searchTerm ? collapsedWhileSearching.projectIds : [];

    useEffect(() => {
        setCollapsedWhileSearching({ term: searchTerm, projectIds: [] });
    }, [searchTerm]);

    useEffect(() => {
        if (sectionAutoExpandProjectId === null) return;

        setExpandedProjectId(sectionAutoExpandProjectId);
    }, [sectionAutoExpandProjectId]);

    function isProjectExpanded(project) {
        if (searchTerm) return !collapsedProjectIds.includes(project.id);

        return project.id === expandedProjectId;
    }

    function toggleExpand(projectId) {
        if (searchTerm) {
            setCollapsedWhileSearching({
                term: searchTerm,
                projectIds: collapsedProjectIds.includes(projectId)
                    ? collapsedProjectIds.filter((id) => id !== projectId)
                    : [...collapsedProjectIds, projectId]
            });
            return;
        }

        setExpandedProjectId((current) => (current === projectId ? null : projectId));
    }

    if (status === LOAD_STATUS.LOADING) {
        return <SidebarTreeSkeleton />;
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
                    onSelectTask={selectTask}
                />
            ))}
        </div>
    );
}
