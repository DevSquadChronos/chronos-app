import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState
} from 'react';
import useTracking from '@/renderer/hooks/use-tracking';
import useTasks from '@/renderer/hooks/use-tasks';
import useTaskLocalOverlay from '@/renderer/hooks/use-task-local-overlay';
import {
    filterTasksForTree,
    getRecentlyTimedTasks,
    groupTasksByProject
} from '@/renderer/lib/task-grouping';
import { TRACKING_SYNC_STATE } from '@/contracts/tracking';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';

export function useTimerWorkspaceState() {
    const { activeOrganizationSlug, status: organizationsStatus } = useOrganizations();

    const tracking = useTracking();
    const { tracking: trackingState, elapsedMs, switchTask } = tracking;

    const [summaryToken, setSummaryToken] = useState(0);
    const syncedCheckpointRef = useRef(null);

    useEffect(() => {
        // Every distinct session identity (a fresh start/switch) bumps immediately — offline included,
        // so a locally pending session shows up right away instead of waiting on a sync that may never
        // come. The eventual SYNCED confirmation bumps again to pick up authoritative backend numbers.
        const checkpoint =
            trackingState === null
                ? null
                : trackingState.syncState === TRACKING_SYNC_STATE.SYNCED
                  ? `${trackingState.sessionId}:synced:${trackingState.durationMs}:${trackingState.status}`
                  : `${trackingState.sessionId}:pending`;

        if (syncedCheckpointRef.current === checkpoint) return;

        syncedCheckpointRef.current = checkpoint;
        setSummaryToken((token) => token + 1);
    }, [trackingState]);

    const trackingWithSummaryToken = { ...tracking, summaryToken };

    const [search, setSearch] = useState('');
    const {
        tasks: fetchedTasks,
        status: tasksStatus,
        error: tasksError,
        stale: tasksStale,
        retry: retryTasks
    } = useTasks(activeOrganizationSlug, organizationsStatus, summaryToken);

    // Local recency/unsynced-today data, applied on top regardless of whether the task list
    // itself is fresh or a stale offline fallback — this is what "started tasks" reorder into
    // Recently Tracked and keep an accurate today total even without a live network round trip.
    const localOverlayByTaskId = useTaskLocalOverlay(activeOrganizationSlug, summaryToken);
    const tasks = useMemo(() => {
        if (Object.keys(localOverlayByTaskId).length === 0) return fetchedTasks;

        return fetchedTasks.map((task) => {
            const overlay = localOverlayByTaskId[task.id];

            if (!overlay) return task;

            return {
                ...task,
                lastTrackedAt: overlay.lastTrackedAt ?? task.lastTrackedAt,
                trackedSecondsToday: task.trackedSecondsToday + overlay.unsyncedTodaySeconds
            };
        });
    }, [fetchedTasks, localOverlayByTaskId]);

    useEffect(() => {
        setSearch('');
    }, [activeOrganizationSlug]);

    const searchTerm = search.trim();
    const projects = groupTasksByProject(
        searchTerm ? filterTasksForTree(tasks, searchTerm) : tasks
    );
    const dailyMs = Object.fromEntries(
        tasks.map((task) => {
            const baseMs = task.trackedSecondsToday * 1000;

            if (trackingState?.task.id !== task.id) return [task.id, baseMs];

            return [task.id, trackingState.dailyBaselineMs + elapsedMs];
        })
    );

    const taskList = {
        tasks,
        status: tasksStatus,
        error: tasksError,
        stale: tasksStale,
        projects,
        search,
        searchTerm,
        onSearchChange: setSearch,
        retry: retryTasks,
        dailyMs
    };

    const [selectedItem, setSelectedItem] = useState(null);
    const [selectedTask, setSelectedTask] = useState(null);
    const lastIndexRef = useRef(-1);

    useEffect(() => {
        setSelectedItem(null);
        setSelectedTask(null);
    }, [activeOrganizationSlug]);

    const trackedTaskId = trackingState?.task.id ?? null;
    const autoExpandProjectId = selectedTask?.project.id ?? null;

    const selectTask = useCallback(
        (section, task) => {
            setSelectedItem({ section, taskId: task.id });
            setSelectedTask(task);

            if (!trackingState || !activeOrganizationSlug || trackingState.task.id === task.id) {
                return;
            }

            void switchTask({
                organizationSlug: activeOrganizationSlug,
                taskId: task.id,
                taskTitle: task.title,
                projectName: task.project.name
            });
        },
        [trackingState, activeOrganizationSlug, switchTask]
    );

    const selectTaskFromProjects = useCallback(
        (task) => selectTask('projects', task),
        [selectTask]
    );

    const selectTaskFromRecentlyTimed = useCallback(
        (task) => selectTask('recently-timed', task),
        [selectTask]
    );

    const recentlyTimedIds = useMemo(
        () =>
            searchTerm
                ? []
                : groupTasksByProject(getRecentlyTimedTasks(tasks)).flatMap((project) =>
                      project.tasks.map((task) => task.id)
                  ),
        [searchTerm, tasks]
    );

    const visibleTaskIds = useMemo(() => {
        const projectIds = projects.flatMap((project) => project.tasks.map((task) => task.id));

        return [...recentlyTimedIds, ...projectIds];
    }, [recentlyTimedIds, projects]);

    const navigateTask = useCallback(
        (direction) => {
            if (visibleTaskIds.length === 0) return false;

            const selectedTaskId = selectedItem?.taskId ?? null;
            const trackedIndex = lastIndexRef.current;
            const currentIndex =
                selectedTaskId !== null &&
                trackedIndex >= 0 &&
                trackedIndex < visibleTaskIds.length &&
                visibleTaskIds[trackedIndex] === selectedTaskId
                    ? trackedIndex
                    : selectedTaskId === null
                      ? -1
                      : visibleTaskIds.indexOf(selectedTaskId);
            const isDown = direction === 'down';
            const nextIndex =
                currentIndex === -1
                    ? isDown
                        ? 0
                        : visibleTaskIds.length - 1
                    : (currentIndex + (isDown ? 1 : -1) + visibleTaskIds.length) %
                      visibleTaskIds.length;

            lastIndexRef.current = nextIndex;

            const taskId = visibleTaskIds[nextIndex];
            const section = nextIndex < recentlyTimedIds.length ? 'recently-timed' : 'projects';
            const task = tasks.find((candidate) => candidate.id === taskId);

            if (!task) return true;

            setSelectedItem({ section, taskId: task.id });
            setSelectedTask(task);

            return true;
        },
        [visibleTaskIds, recentlyTimedIds, tasks, selectedItem]
    );

    const taskSelection = {
        selectedItem,
        selectedTask,
        trackedTaskId,
        autoExpandProjectId,
        selectTask: selectTaskFromProjects,
        selectRecentlyTimedTask: selectTaskFromRecentlyTimed,
        navigateTask
    };

    return {
        tracking: trackingWithSummaryToken,
        taskList,
        taskSelection
    };
}

export const TimerWorkspaceContext = createContext(null);

export const TimerWorkspaceProvider = TimerWorkspaceContext.Provider;

export const useTimerWorkspace = () => useContext(TimerWorkspaceContext);
