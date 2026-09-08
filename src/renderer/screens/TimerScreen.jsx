import { useEffect, useState } from 'react';
import TopBar from '@/components/layout/TopBar';
import WorkspaceBar from '@/components/layout/WorkspaceBar';
import TaskListPanel from '@/screens/TaskListPanel';
import TaskDetailPanel from '@/screens/TaskDetailPanel';
import useTracking from '@/hooks/use-tracking';
import { Card, CardContent } from '@/components/ui/card.tsx';

export default function TimerScreen({ email }) {
    const [organizations, setOrganizations] = useState([]);
    const [organizationsStatus, setOrganizationsStatus] = useState('loading');
    const [activeOrganizationId, setActiveOrganizationId] = useState(null);

    const [tasks, setTasks] = useState([]);
    const [tasksStatus, setTasksStatus] = useState('loading');
    const [tasksError, setTasksError] = useState(null);
    const [selectedTaskId, setSelectedTaskId] = useState(null);
    const [search, setSearch] = useState('');
    const [reloadToken, setReloadToken] = useState(0);

    const { tracking, elapsedMs, error: trackingError, start, pause, resume, stop } = useTracking();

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
        setSelectedTaskId(null);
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

        window.api?.tasks.listAssigned(activeOrganizationSlug).then((result) => {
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

    const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? null;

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
                        <TaskListPanel
                            status={tasksStatus}
                            errorCode={tasksError}
                            tasks={tasks}
                            search={search}
                            onSearchChange={setSearch}
                            selectedTaskId={selectedTaskId}
                            onSelectTask={setSelectedTaskId}
                            onRetry={() => setReloadToken((token) => token + 1)}
                        />
                        <TaskDetailPanel task={selectedTask} />
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
