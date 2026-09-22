import { useCallback, useEffect, useRef, useState } from 'react';
import TimerPanel from '@/components/timer/TimerPanel';
import StatCards from '@/components/timer/StatCards';
import TimelineTable from '@/components/timer/TimelineTable';
import Sidebar from '@/components/sidebar/Sidebar';
import useTracking from '@/hooks/use-tracking';
import useScreenshotWarning from '@/hooks/use-screenshot-warning';
import useSyncStatus from '@/hooks/use-sync-status';
import useTimeSummary from '@/hooks/use-time-summary';
import useTimeEntries from '@/hooks/use-time-entries';
import { filterTasksForTree, groupTasksByProject } from '@/screens/task-grouping';
import { buildTimelineRows } from '@/lib/timeline';
import { startOfDay } from '../../helpers/periods';
import { LOAD_STATUS } from '@/lib/status';
import { TASKS_ERROR_CODE } from '../../contracts/organizations';
import { TRACKING_STATUS, TRACKING_SYNC_STATE } from '../../contracts/tracking';

export default function TimerScreen({ email, name, avatar, dark, onToggleDark, onSignedOut }) {
    const [organizations, setOrganizations] = useState([]);
    const [organizationsStatus, setOrganizationsStatus] = useState(LOAD_STATUS.LOADING);
    const [activeOrganizationId, setActiveOrganizationId] = useState(null);

    const [tasks, setTasks] = useState([]);
    const [tasksStatus, setTasksStatus] = useState(LOAD_STATUS.LOADING);
    const [tasksError, setTasksError] = useState(null);
    const [selectedTaskId, setSelectedTaskId] = useState(null);
    const [search, setSearch] = useState('');
    const [reloadToken, setReloadToken] = useState(0);
    const [summaryToken, setSummaryToken] = useState(0);
    const [dailyMs, setDailyMs] = useState({});

    const trackedTaskIdRef = useRef(null);
    const syncedSessionMsRef = useRef(0);
    const readSessionRef = useRef(null);
    const openSessionRef = useRef(null);
    const loadedOrganizationSlugRef = useRef(null);
    const syncedCheckpointRef = useRef(null);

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

    const {
        summary,
        status: summaryStatus,
        stale: summaryStale,
        retry: retrySummary
    } = useTimeSummary(activeOrganizationSlug, summaryToken);

    const {
        entries: timeEntries,
        status: timelineStatus,
        stale: timelineStale,
        retry: retryTimeline
    } = useTimeEntries(activeOrganizationSlug, summaryToken);

    useEffect(() => {
        setSelectedTaskId(null);
        setSearch('');
    }, [activeOrganizationSlug]);

    useEffect(() => {
        if (organizationsStatus === LOAD_STATUS.LOADING) return undefined;

        if (!activeOrganizationSlug) {
            loadedOrganizationSlugRef.current = null;
            setTasks([]);
            setTasksStatus(
                organizationsStatus === LOAD_STATUS.ERROR ? LOAD_STATUS.ERROR : LOAD_STATUS.EMPTY
            );
            return undefined;
        }

        const isOrganizationChange = loadedOrganizationSlugRef.current !== activeOrganizationSlug;
        loadedOrganizationSlugRef.current = activeOrganizationSlug;

        let cancelled = false;

        setTasksStatus((current) =>
            isOrganizationChange || current !== LOAD_STATUS.READY ? LOAD_STATUS.LOADING : current
        );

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

    useEffect(() => {
        const checkpoint =
            tracking?.syncState === TRACKING_SYNC_STATE.SYNCED
                ? `${tracking.sessionId}:${tracking.accumulatedMs}`
                : tracking
                  ? syncedCheckpointRef.current
                  : null;

        if (syncedCheckpointRef.current === checkpoint) return;

        syncedCheckpointRef.current = checkpoint;
        setSummaryToken((token) => token + 1);
    }, [tracking]);

    const searchTerm = search.trim();
    const visibleTasks = searchTerm ? filterTasksForTree(tasks, searchTerm) : tasks;
    const projects = groupTasksByProject(visibleTasks);
    const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? null;
    const trackedTaskId = tracking?.task.id ?? null;
    const autoExpandTask = selectedTask ?? tasks.find((task) => task.id === trackedTaskId) ?? null;
    const autoExpandProjectId = autoExpandTask?.project.id ?? null;
    const trackedTotalMs = (dailyMs[trackedTaskId] ?? 0) + elapsedMs;
    const tracksActiveOrganization =
        tracking !== null && tracking.organizationSlug === activeOrganizationSlug;
    const todayMs =
        Math.max(
            0,
            (summary?.todaySeconds ?? 0) * 1000 -
                (tracksActiveOrganization ? tracking.accumulatedMs : 0)
        ) + (tracksActiveOrganization ? elapsedMs : 0);
    const displayDailyMs =
        trackedTaskId === null ? dailyMs : { ...dailyMs, [trackedTaskId]: trackedTotalMs };
    const timelineRows = buildTimelineRows(timeEntries ?? [], {
        dayStart: startOfDay(new Date()).getTime(),
        now: Date.now(),
        runningSince:
            tracksActiveOrganization && tracking.status === TRACKING_STATUS.RUNNING
                ? tracking.runningSince
                : null
    });

    const editEntry = useCallback(
        (row) => {
            if (!activeOrganizationSlug) return;

            void window.api?.timeEntries?.openProject(activeOrganizationSlug, row.projectId);
        },
        [activeOrganizationSlug]
    );

    const selectTask = useCallback(
        (taskId) => {
            const picked = tasks.find((task) => task.id === taskId);

            setSelectedTaskId(taskId);

            if (!picked) return;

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
        <div className="flex h-full min-h-0 w-full">
            <Sidebar
                organizations={organizations}
                activeOrganizationId={activeOrganizationId}
                onSelectOrganization={setActiveOrganizationId}
                organizationsEmptyLabel={
                    organizationsStatus === LOAD_STATUS.ERROR
                        ? 'Organizations unavailable'
                        : 'No organizations yet'
                }
                tasks={tasks}
                tasksStatus={tasksStatus}
                tasksError={tasksError}
                projects={projects}
                search={search}
                searchTerm={searchTerm}
                onSearchChange={setSearch}
                autoExpandProjectId={autoExpandProjectId}
                selectedTaskId={selectedTaskId}
                trackedTaskId={trackedTaskId}
                dailyMs={displayDailyMs}
                onSelectTask={selectTask}
                onRetry={() => setReloadToken((token) => token + 1)}
                email={email}
                name={name}
                avatar={avatar}
                dark={dark}
                onToggleDark={onToggleDark}
                onSignedOut={onSignedOut}
            />

            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
                    <TimerPanel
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

                    <StatCards
                        summary={summary}
                        status={summaryStatus}
                        stale={summaryStale}
                        todayMs={todayMs}
                        onRetry={retrySummary}
                    />

                    <TimelineTable
                        rows={timelineRows}
                        status={timelineStatus}
                        stale={timelineStale}
                        onRetry={retryTimeline}
                        onEdit={editEntry}
                    />
                </div>
            </div>
        </div>
    );
}
