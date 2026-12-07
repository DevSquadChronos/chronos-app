import { Plus, SearchX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import { Button } from '@/renderer/components/ui/button.jsx';
import { Skeleton } from '@/renderer/components/ui/skeleton.jsx';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import useExpandedProjects from '@/renderer/hooks/use-expanded-projects';
import { LOAD_STATUS } from '@/renderer/lib/status';
import ProjectNode from './ProjectNode';
import SectionHeading from './SectionHeading';

function SidebarMessage({ children }) {
    return <p className="px-6 py-4 text-sm text-sidenav-text-faint">{children}</p>;
}

function SidebarTreeSkeleton() {
    const { t } = useTranslation();

    return (
        <div
            className="flex flex-col gap-1 px-3 pb-3"
            role="status"
            aria-label={t('Loading projects')}
        >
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
    const { t } = useTranslation();
    const { taskList, taskSelection, todayPlan, newTask } = useTimerWorkspace();
    const { selectedItem, trackedTaskId, runningTaskId, autoExpandProjectId, selectTask } =
        taskSelection;
    const {
        status,
        error: errorCode,
        projects,
        searchTerm,
        noMatches,
        dailyMs,
        retry: onRetry
    } = taskList;
    const isSelected = selectedItem?.section === 'projects';
    const selectedTaskId = isSelected ? selectedItem.taskId : null;
    const sectionAutoExpandProjectId = isSelected ? autoExpandProjectId : null;

    const { isExpanded, toggle, expand } = useExpandedProjects();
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
        if (sectionAutoExpandProjectId === null) {
            return;
        }

        expand(sectionAutoExpandProjectId);
    }, [sectionAutoExpandProjectId, selectedTaskId, expand]);

    function isProjectExpanded(project) {
        if (searchTerm) {
            return !collapsedProjectIds.includes(project.id);
        }

        return isExpanded(project.id);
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

        toggle(projectId);
    }

    if (status === LOAD_STATUS.LOADING) {
        return <SidebarTreeSkeleton />;
    }

    if (status === LOAD_STATUS.EMPTY) {
        return (
            <SidebarMessage>
                {t(
                    'You are not on any project with tasks yet. Contact your Product Manager or Owner to get access.'
                )}
            </SidebarMessage>
        );
    }

    if (status === LOAD_STATUS.ERROR && errorCode === TASKS_ERROR_CODE.FORBIDDEN) {
        return (
            <SidebarMessage>{t('You no longer have access to this organization.')}</SidebarMessage>
        );
    }

    if (status === LOAD_STATUS.ERROR) {
        return (
            <div className="flex flex-col items-start gap-2 px-6 py-4">
                <p className="text-sm text-sidenav-text-faint">
                    {t("We couldn't load your projects.")}
                </p>
                <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                    {t('Try again')}
                </Button>
            </div>
        );
    }

    if (searchTerm && projects.length === 0) {
        if (!noMatches) {
            return null;
        }

        return (
            <div className="mx-3 mt-2 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-sidenav-field-border px-5 py-7 text-center">
                <span className="flex size-10 items-center justify-center rounded-full bg-white/[0.08] text-sidenav-text-muted">
                    <SearchX className="size-5" aria-hidden="true" />
                </span>
                <p className="text-sm font-bold text-sidenav-text">{t('No tasks found')}</p>
                <p className="text-xs break-words text-sidenav-text-faint">
                    {t('Create “{{term}}” as a new task.', { term: searchTerm })}
                </p>
                <button
                    type="button"
                    onClick={() => newTask.openNewTask(searchTerm, true)}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-sidenav-field-border bg-white/[0.08] px-3.5 py-1.5 text-xs font-bold text-white transition-colors outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-brand-electric"
                >
                    <Plus className="size-3.5" aria-hidden="true" />
                    {t('Create task')}
                </button>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-1 px-3 pb-3">
            <SectionHeading title={t('Projects')} meta={`· ${projects.length}`} rule />

            {projects.map((project) => (
                <ProjectNode
                    key={project.id}
                    project={project}
                    isExpanded={isProjectExpanded(project)}
                    onToggleExpand={toggleExpand}
                    selectedTaskId={selectedTaskId}
                    trackedTaskId={trackedTaskId}
                    runningTaskId={runningTaskId}
                    dailyMs={dailyMs}
                    isPinned={todayPlan.isPinned}
                    drag={todayPlan.drag}
                    onSelectTask={selectTask}
                    onTogglePin={todayPlan.togglePin}
                />
            ))}
        </div>
    );
}
