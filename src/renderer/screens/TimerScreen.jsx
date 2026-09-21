import { useCallback, useEffect, useRef, useState } from 'react';
import TopBar from '@/components/layout/TopBar';
import WorkspaceBar from '@/components/layout/WorkspaceBar';
import ProjectListPanel from '@/screens/ProjectListPanel';
import TaskListPanel from '@/screens/TaskListPanel';
import useTracking from '@/hooks/use-tracking';
import useScreenshotWarning from '@/hooks/use-screenshot-warning';
import useSyncStatus from '@/hooks/use-sync-status';
import {
    filterProjectsByName,
    filterTasksByTitle,
    groupTasksByProject
} from '@/screens/task-grouping';
import { Card, CardContent } from '@/components/ui/card.tsx';
import { LOAD_STATUS } from '@/lib/status';
import { TASKS_ERROR_CODE } from '../../contracts/organizations';
import { TRACKING_SYNC_STATE } from '../../contracts/tracking';

export default function TimerScreen({ email }) {
    const [organizations, setOrganizations] = useState([]);
    const [organizationsStatus, setOrganizationsStatus] = useState(LOAD_STATUS.LOADING);
    const [activeOrganizationId, setActiveOrganizationId] = useState(null);

    const [tasks, setTasks] = useState([]);
    const [tasksStatus, setTasksStatus] = useState(LOAD_STATUS.LOADING);
    const [tasksError, setTasksError] = useState(null);
    const [selectedProjectId, setSelectedProjectId] = useState(null);
    const [selectedTaskId, setSelectedTaskId] = useState(null);
    const [search, setSearch] = useState('');
    const [reloadToken, setReloadToken] = useState(0);
    const [dailyMs, setDailyMs] = useState({});

    const trackedTaskIdRef = useRef(null);
    const syncedSessionMsRef = useRef(0);
    const readSessionRef = useRef(null);
    const openSessionRef = useRef(null);

    const {
        tracking,
        elapsedMs,
        error: trackingError,
        start,
        pause,
        resume,
        switchTask
    } = useTracking();
    const screenshotWarning = useScreenshotWarning();
    const syncStatus = useSyncStatus();

    useEffect(() => {
        let cancelled = false;

        window.api?.organizations.list().then((result) => {
            if (cancelled) return;

            if (!result?.ok) {
                setOrganizations([]);
                setOrganizationsStatus(LOAD_STATUS.ERROR);
                return;
            }

            const list = result.organizations;
            const initial = list.find((organization) => organization.isCurrent) ?? list[0];

            setOrganizations(list);
            setOrganizationsStatus(LOAD_STATUS.READY);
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
        if (organizationsStatus === LOAD_STATUS.LOADING) return undefined;

        if (!activeOrganizationSlug) {
            setTasks([]);
            setTasksStatus(
                organizationsStatus === LOAD_STATUS.ERROR ? LOAD_STATUS.ERROR : LOAD_STATUS.EMPTY
            );
            return undefined;
        }

        let cancelled = false;

        setTasksStatus(LOAD_STATUS.LOADING);

        window.api?.tasks.list(activeOrganizationSlug).then((result) => {
            if (cancelled) return;

            if (!result?.ok) {
                setTasks([]);
                setTasksError(result?.error?.code ?? TASKS_ERROR_CODE.UNKNOWN_ERROR);
                setTasksStatus(LOAD_STATUS.ERROR);
                return;
            }

            setTasks(result.tasks);
            setTasksStatus(result.tasks.length === 0 ? LOAD_STATUS.EMPTY : LOAD_STATUS.READY);
            setDailyMs((current) => {
                const next = { ...current };

                for (const task of result.tasks) {
                    const trackedMs = task.trackedSecondsToday * 1000;

                    next[task.id] =
                        task.id === trackedTaskIdRef.current
                            ? Math.max(0, trackedMs - syncedSessionMsRef.current)
                            : trackedMs;
                }

                return next;
            });
        });

        return () => {
            cancelled = true;
        };
    }, [activeOrganizationSlug, organizationsStatus, reloadToken]);

    useEffect(() => {
        const open = openSessionRef.current;

        if (open && open.sessionId !== (tracking?.sessionId ?? null)) {
            setDailyMs((current) => ({
                ...current,
                [open.taskId]: (current[open.taskId] ?? 0) + open.elapsedMs
            }));
        }

        openSessionRef.current = tracking
            ? { sessionId: tracking.sessionId, taskId: tracking.task.id, elapsedMs }
            : null;
        trackedTaskIdRef.current = tracking?.task.id ?? null;
        syncedSessionMsRef.current = tracking?.accumulatedMs ?? 0;
    }, [tracking, elapsedMs]);

    useEffect(() => {
        if (tracking?.syncState !== TRACKING_SYNC_STATE.SYNCED) return;
        if (readSessionRef.current === tracking.sessionId) return;

        readSessionRef.current = tracking.sessionId;
        setReloadToken((token) => token + 1);
    }, [tracking]);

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
    const trackedTaskId = tracking?.task.id ?? null;
    const trackedTotalMs = (dailyMs[trackedTaskId] ?? 0) + elapsedMs;
    const displayDailyMs =
        trackedTaskId === null ? dailyMs : { ...dailyMs, [trackedTaskId]: trackedTotalMs };

    function selectProject(projectId) {
        setSelectedProjectId(projectId);
        setSearch('');
    }

    const selectTask = useCallback(
        (taskId) => {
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
        },
        [tasks, tracking, activeOrganizationSlug, switchTask]
    );

    async function handleStart() {
        if (!selectedTask || !activeOrganizationSlug) return;

        await start({
            organizationSlug: activeOrganizationSlug,
            taskId: selectedTask.id,
            taskTitle: selectedTask.title,
            projectName: selectedTask.project.name
        });
    }

    return (
        <>
            <div className="bg-card">
                <TopBar
                    selectedTask={selectedTask}
                    tracking={tracking}
                    elapsedMs={trackedTotalMs}
                    error={trackingError}
                    screenshotWarning={screenshotWarning}
                    syncStatus={syncStatus}
                    onStart={handleStart}
                    onPause={pause}
                    onResume={resume}
                />
                <WorkspaceBar
                    organizations={organizations}
                    activeOrganizationId={activeOrganizationId}
                    onSelectOrganization={setActiveOrganizationId}
                    emptyLabel={
                        organizationsStatus === LOAD_STATUS.ERROR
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
                            dailyMs={displayDailyMs}
                            trackedTaskId={trackedTaskId}
                            selectedTaskId={selectedTaskId}
                            onSelectTask={selectTask}
                        />
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
