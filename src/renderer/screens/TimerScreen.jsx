import { useEffect, useState } from 'react';
import TopBar from '@/components/layout/TopBar';
import WorkspaceBar from '@/components/layout/WorkspaceBar';
import ProjectListPanel from '@/screens/ProjectListPanel';
import TaskListPanel from '@/screens/TaskListPanel';
import useTracking from '@/hooks/use-tracking';
import {
    filterProjectsByName,
    filterTasksByTitle,
    groupTasksByProject
} from '@/screens/task-grouping';
import { Card, CardContent } from '@/components/ui/card.tsx';

export default function TimerScreen({ email }) {
    const [organizations, setOrganizations] = useState([]);
    const [organizationsStatus, setOrganizationsStatus] = useState('loading');
    const [activeOrganizationId, setActiveOrganizationId] = useState(null);

    const [tasks, setTasks] = useState([]);
    const [tasksStatus, setTasksStatus] = useState('loading');
    const [tasksError, setTasksError] = useState(null);
    const [selectedProjectId, setSelectedProjectId] = useState(null);
    const [selectedTaskId, setSelectedTaskId] = useState(null);
    const [search, setSearch] = useState('');
    const [reloadToken, setReloadToken] = useState(0);

    const {
        tracking,
        elapsedMs,
        error: trackingError,
        start,
        pause,
        resume,
        stop,
        switchTask
    } = useTracking();

    useEffect(() => {
        let cancelled = false;

        window.api?.organizations.list().then((result) => {
            if (cancelled) return;

            if (!result?.ok) {
                setOrganizations([]);
                setOrganizationsStatus('error');
                return;
            }

            const list = result.organizations;
            const initial = list.find((organization) => organization.isCurrent) ?? list[0];

            setOrganizations(list);
            setOrganizationsStatus('ready');
            setActiveOrganizationId(initial?.id ?? null);
        });

        return () => {
            cancelled = true;
        };
    }, []);

    const activeOrganization =
        organizations.find((organization) => organization.id === activeOrganizationId) ?? null;
    const activeOrganizationSlug = activeOrganization?.slug ?? null;

    useEffect(() => {
        setSelectedProjectId(null);
        setSelectedTaskId(null);
        setSearch('');
    }, [activeOrganizationSlug]);

    useEffect(() => {
        if (organizationsStatus === 'loading') return undefined;

        if (!activeOrganizationSlug) {
            setTasks([]);
            setTasksStatus(organizationsStatus === 'error' ? 'error' : 'empty');
            return undefined;
        }

        let cancelled = false;

        setTasksStatus('loading');

        window.api?.tasks.list(activeOrganizationSlug).then((result) => {
            if (cancelled) return;

            if (!result?.ok) {
                setTasks([]);
                setTasksError(result?.error?.code ?? 'unknown_error');
                setTasksStatus('error');
                return;
            }

            setTasks(result.tasks);
            setTasksStatus(result.tasks.length === 0 ? 'empty' : 'ready');
        });

        return () => {
            cancelled = true;
        };
    }, [activeOrganizationSlug, organizationsStatus, reloadToken]);

    const searchTerm = search.trim();
    const allProjects = groupTasksByProject(tasks);
    const projects = filterProjectsByName(allProjects, searchTerm);
    const listedProjectIds = new Set(projects.map((project) => project.id));
    const activeProject = searchTerm
        ? null
        : (allProjects.find((project) => project.id === selectedProjectId) ?? null);
    const visibleTasks = searchTerm
        ? filterTasksByTitle(tasks, searchTerm)
        : (activeProject?.tasks ?? []);
    const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? null;

    function selectProject(projectId) {
        setSelectedProjectId(projectId);
        setSearch('');
    }

    function selectTask(taskId) {
        const picked = tasks.find((task) => task.id === taskId);

        setSelectedTaskId(taskId);

        if (!picked) return;

        setSelectedProjectId(picked.project.id);

        if (!tracking || !activeOrganizationSlug || tracking.task.id === picked.id) return;

        void switchTask({
            organizationSlug: activeOrganizationSlug,
            taskId: picked.id,
            taskTitle: picked.title,
            projectName: picked.project.name
        });
    }

    async function handleStart() {
        if (!selectedTask || !activeOrganizationSlug) return;

        await start({
            organizationSlug: activeOrganizationSlug,
            taskId: selectedTask.id,
            taskTitle: selectedTask.title,
            projectName: selectedTask.project.name
        });
    }

    async function handleStop() {
        const result = await stop();

        if (result?.ok) setSelectedTaskId(null);
    }

    return (
        <>
            <div className="bg-card">
                <TopBar
                    selectedTask={selectedTask}
                    tracking={tracking}
                    elapsedMs={elapsedMs}
                    error={trackingError}
                    onStart={handleStart}
                    onPause={pause}
                    onResume={resume}
                    onStop={handleStop}
                />
                <WorkspaceBar
                    organizations={organizations}
                    activeOrganizationId={activeOrganizationId}
                    onSelectOrganization={setActiveOrganizationId}
                    emptyLabel={
                        organizationsStatus === 'error'
                            ? 'Organizations unavailable'
                            : 'No organizations yet'
                    }
                    email={email}
                />
            </div>

            <div className="min-h-0 flex-1 p-4">
                <Card className="h-full py-1">
                    <CardContent className="flex min-h-0 flex-1 p-1">
                        <ProjectListPanel
                            status={tasksStatus}
                            errorCode={tasksError}
                            projects={projects}
                            search={search}
                            onSearchChange={setSearch}
                            selectedProjectId={selectedProjectId}
                            onSelectProject={selectProject}
                            onRetry={() => setReloadToken((token) => token + 1)}
                        />
                        <TaskListPanel
                            status={tasksStatus}
                            project={activeProject}
                            tasks={visibleTasks}
                            searchTerm={searchTerm}
                            listedProjectIds={listedProjectIds}
                            selectedTaskId={selectedTaskId}
                            onSelectTask={selectTask}
                        />
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
