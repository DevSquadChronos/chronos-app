import { AlarmClock, Hourglass } from 'lucide-react';
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState
} from 'react';
import { useTranslation } from 'react-i18next';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import { TIMEBOX_ERROR_CODE } from '@/contracts/timebox';
import { TRACKING_STATUS, TRACKING_SYNC_STATE } from '@/contracts/tracking';
import { formatTimeboxMinutes, timeboxAlertText, timeboxUsedMs } from '@/helpers/timebox';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import { useToasts } from '@/renderer/contexts/ToastProvider';
import useCalendarPlan, { CALENDAR_ROW_PREFIX } from '@/renderer/hooks/use-calendar-plan';
import useDayKey from '@/renderer/hooks/use-day-key';
import useRowFlip from '@/renderer/hooks/use-row-flip';
import useSettledDaily, { MIN_SETTLED_MS } from '@/renderer/hooks/use-settled-daily';
import useTaskLocalOverlay from '@/renderer/hooks/use-task-local-overlay';
import useTaskPins from '@/renderer/hooks/use-task-pins';
import useTasks from '@/renderer/hooks/use-tasks';
import useTodayDrag from '@/renderer/hooks/use-today-drag';
import useTodayOrder from '@/renderer/hooks/use-today-order';
import useTracking from '@/renderer/hooks/use-tracking';
import {
    filterTasksForTree,
    getRecentlyTimedTasks,
    groupTasksByProject
} from '@/renderer/lib/task-grouping';
import { insertInOrder, orderTodayTasks, removeFromOrder } from '@/renderer/lib/today-plan';

const MAX_TOASTS = 3;

export function useTimerWorkspaceState() {
    const { t } = useTranslation();
    const { activeOrganizationSlug, status: organizationsStatus } = useOrganizations();

    const tracking = useTracking();
    const { tracking: trackingState, elapsedMs, start, switchTask, resume, pause } = tracking;
    const toasts = useToasts();

    const [summaryToken, setSummaryToken] = useState(0);
    const [timeDataToken, setTimeDataToken] = useState(0);
    const syncedCheckpointRef = useRef(null);

    useEffect(() => {
        const checkpoint =
            trackingState === null
                ? null
                : trackingState.syncState === TRACKING_SYNC_STATE.SYNCED
                  ? `${trackingState.sessionId}:synced:${trackingState.durationMs}:${trackingState.status}`
                  : `${trackingState.sessionId}:pending`;

        if (syncedCheckpointRef.current === checkpoint) {
            return;
        }

        syncedCheckpointRef.current = checkpoint;
        setSummaryToken((token) => token + 1);
    }, [trackingState]);

    useEffect(
        () =>
            window.api?.timeData?.onChanged(({ organizationSlug }) => {
                if (organizationSlug === null || organizationSlug === activeOrganizationSlug) {
                    setSummaryToken((token) => token + 1);
                    setTimeDataToken((token) => token + 1);
                }
            }),
        [activeOrganizationSlug]
    );

    const trackingWithSummaryToken = { ...tracking, summaryToken };
    const dayKey = useDayKey();
    const reloadToken = `${summaryToken}:${dayKey}`;
    const tasksReloadToken = `${timeDataToken}:${dayKey}`;

    const [search, setSearch] = useState('');
    const {
        tasks: fetchedTasks,
        status: tasksStatus,
        error: tasksError,
        stale: tasksStale,
        retry: retryTasks,
        patchTask,
        addTask
    } = useTasks(activeOrganizationSlug, organizationsStatus, tasksReloadToken);

    const localOverlayByTaskId = useTaskLocalOverlay(activeOrganizationSlug, reloadToken);
    const tasks = useMemo(() => {
        if (Object.keys(localOverlayByTaskId).length === 0) {
            return fetchedTasks;
        }

        return fetchedTasks.map((task) => {
            const overlay = localOverlayByTaskId[task.id];

            if (!overlay) {
                return task;
            }

            return {
                ...task,
                lastTrackedAt: overlay.lastTrackedAt ?? task.lastTrackedAt,
                trackedSecondsToday: task.trackedSecondsToday + overlay.unsyncedTodaySeconds
            };
        });
    }, [fetchedTasks, localOverlayByTaskId]);

    const [toastItems, setToastItems] = useState([]);
    const toastIdRef = useRef(0);

    const notify = useCallback((title, tone) => {
        toastIdRef.current += 1;
        const toast = { id: toastIdRef.current, title, tone };

        setToastItems((current) => [...current, toast].slice(-MAX_TOASTS));
    }, []);

    const dismissToast = useCallback(
        (id) => setToastItems((current) => current.filter((toast) => toast.id !== id)),
        []
    );

    useEffect(
        () =>
            window.api?.tracking?.onProjectArchived?.(() =>
                notify(
                    t('This project was archived. Time can no longer be tracked on it.'),
                    'neutral'
                )
            ),
        [notify, t]
    );

    const [newTaskState, setNewTaskState] = useState({
        open: false,
        initialName: '',
        fromSearch: false
    });

    const [timeboxSheet, setTimeboxSheet] = useState({ open: false, taskId: null });

    useEffect(() => {
        setSearch('');
        setNewTaskState((current) => (current.open ? { ...current, open: false } : current));
        setTimeboxSheet((current) => (current.open ? { ...current, open: false } : current));
        setToastItems([]);
    }, [activeOrganizationSlug]);

    const searchTerm = search.trim();
    const projects = groupTasksByProject(
        searchTerm ? filterTasksForTree(tasks, searchTerm) : tasks
    );
    const trackedTaskId = trackingState?.task.id ?? null;
    const liveDailyMs = trackingState ? trackingState.dailyBaselineMs + elapsedMs : 0;
    const settledDailyMs = useSettledDaily(
        activeOrganizationSlug,
        dayKey,
        trackedTaskId,
        liveDailyMs,
        tasks
    );

    const dailyMs = Object.fromEntries(
        tasks.map((task) => {
            const baseMs = task.trackedSecondsToday * 1000;

            if (trackedTaskId !== task.id) {
                return [task.id, Math.max(baseMs, settledDailyMs(task.id))];
            }

            return [
                task.id,
                trackingState.status === TRACKING_STATUS.PAUSED
                    ? Math.max(liveDailyMs, MIN_SETTLED_MS)
                    : liveDailyMs
            ];
        })
    );

    const [selectedItem, setSelectedItem] = useState(null);
    const [selectedTask, setSelectedTask] = useState(null);
    const lastIndexRef = useRef(-1);

    useEffect(() => {
        setSelectedItem(null);
        setSelectedTask(null);
    }, [activeOrganizationSlug]);

    const runningTaskId =
        trackingState?.status === TRACKING_STATUS.RUNNING ? trackingState.task.id : null;
    const autoExpandProjectId = selectedTask?.project.id ?? null;

    const startingRef = useRef(false);

    const selectTask = useCallback(
        (section, task) => {
            setSelectedItem({ section, taskId: task.id });
            setSelectedTask(task);

            if (!activeOrganizationSlug) {
                return;
            }

            if (trackingState?.task.id === task.id) {
                if (trackingState.status === TRACKING_STATUS.PAUSED) {
                    void resume();
                }

                return;
            }

            const input = {
                organizationSlug: activeOrganizationSlug,
                taskId: task.id,
                taskTitle: task.title,
                projectName: task.project.name
            };

            if (trackingState) {
                void switchTask(input);

                return;
            }

            if (startingRef.current) {
                return;
            }

            startingRef.current = true;
            void start(input).finally(() => {
                startingRef.current = false;
            });
        },
        [trackingState, activeOrganizationSlug, start, switchTask, resume]
    );

    const confirmPin = useCallback(
        (_taskId, pinned) => notify(pinned ? 'Pinned to today' : 'Unpinned', 'neutral'),
        [notify]
    );
    const {
        isPinned,
        setPinned,
        notice: pinNotice
    } = useTaskPins(activeOrganizationSlug, tasks, patchTask, { onConfirmed: confirmPin });
    const { order: todayOrder, saveOrder: saveTodayOrder } = useTodayOrder(
        activeOrganizationSlug,
        dayKey
    );
    const pinnedTasks = orderTodayTasks(
        tasks.filter((task) => isPinned(task.id)),
        todayOrder
    );
    const todayTasks = searchTerm ? filterTasksForTree(pinnedTasks, searchTerm) : pinnedTasks;
    const todayTotalMs = pinnedTasks.reduce((total, task) => total + (dailyMs[task.id] ?? 0), 0);
    const pinnedIdsKey = pinnedTasks.map((task) => task.id).join(',');
    const { ref: flipRef, snapshot: snapshotRows } = useRowFlip();

    const togglePin = useCallback(
        (task) => {
            const pinned = !isPinned(task.id);
            const currentIds = pinnedIdsKey ? pinnedIdsKey.split(',').map(Number) : [];

            snapshotRows(pinned ? `today:${task.id}` : `recent:${task.id}`);
            saveTodayOrder(
                pinned ? insertInOrder(currentIds, task.id) : removeFromOrder(currentIds, task.id)
            );
            setPinned(task.id, pinned);
        },
        [isPinned, setPinned, saveTodayOrder, pinnedIdsKey, snapshotRows]
    );

    const placeInToday = useCallback(
        (taskId, target) => {
            const currentIds = pinnedIdsKey ? pinnedIdsKey.split(',').map(Number) : [];

            snapshotRows(`today:${taskId}`);
            saveTodayOrder(insertInOrder(currentIds, taskId, target.taskId, target.position));
        },
        [pinnedIdsKey, saveTodayOrder, snapshotRows]
    );

    const pinInToday = useCallback(
        (taskId, target) => {
            placeInToday(taskId, target);
            setPinned(taskId, true);
        },
        [placeInToday, setPinned]
    );

    const calendar = useCalendarPlan({
        organizationSlug: activeOrganizationSlug,
        dayKey,
        tasks,
        isPinned,
        dailyMs,
        trackedTaskId,
        searchTerm,
        addTask,
        selectTask,
        togglePin,
        pinInToday,
        notify
    });

    const { pinAt: pinCalendarAt } = calendar;
    const pinDroppedAt = useCallback(
        (dragId, target) =>
            String(dragId).startsWith(CALENDAR_ROW_PREFIX)
                ? pinCalendarAt(dragId, target)
                : pinInToday(dragId, target),
        [pinCalendarAt, pinInToday]
    );

    const {
        enabled: dragEnabled,
        draggingTaskId,
        target: dropTarget,
        start: startDrag,
        hover: hoverDrag,
        drop: dropDrag,
        end: endDrag
    } = useTodayDrag({
        enabled: !searchTerm,
        isPinned,
        onMove: placeInToday,
        onPinAt: pinDroppedAt
    });

    const startTaskDrag = useCallback((task) => startDrag(task.id), [startDrag]);
    const hoverTask = useCallback(
        (task, position) => hoverDrag({ taskId: task.id, position }),
        [hoverDrag]
    );
    const hoverEmpty = useCallback(
        () => hoverDrag({ taskId: 'empty', position: 'after' }),
        [hoverDrag]
    );

    const todayPlan = {
        tasks: todayTasks,
        pinnedCount: pinnedTasks.length,
        totalMs: todayTotalMs,
        isPinned,
        togglePin,
        notice: pinNotice,
        flipRef,
        drag: {
            enabled: dragEnabled,
            draggingTaskId,
            target: dropTarget,
            startTask: startTaskDrag,
            hoverTask,
            hoverEmpty,
            drop: dropDrag,
            end: endDrag
        }
    };

    const recentlyTimedTasks = getRecentlyTimedTasks(tasks.filter((task) => !isPinned(task.id)));
    const recentlyTimedKey = recentlyTimedTasks.map((task) => task.id).join(',');

    const openNewTask = useCallback(
        (name = '', fromSearch = false) =>
            setNewTaskState({ open: true, initialName: name, fromSearch }),
        []
    );

    const closeNewTask = useCallback(
        () => setNewTaskState((current) => ({ ...current, open: false })),
        []
    );

    const createTask = useCallback(
        async (draft) => {
            const result = await Promise.resolve(
                window.api?.tasks?.create?.(activeOrganizationSlug, draft)
            ).catch(() => null);

            if (!result) {
                return { ok: false, error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR } };
            }

            if (!result.ok) {
                return result;
            }

            const currentIds = pinnedIdsKey ? pinnedIdsKey.split(',').map(Number) : [];

            addTask(result.task);
            saveTodayOrder(insertInOrder(currentIds, result.task.id));

            if (newTaskState.fromSearch) {
                setSearch('');
            }

            setNewTaskState((current) => ({ ...current, open: false }));
            notify('Task created and pinned', 'success');

            return result;
        },
        [
            activeOrganizationSlug,
            pinnedIdsKey,
            addTask,
            saveTodayOrder,
            newTaskState.fromSearch,
            notify
        ]
    );

    const newTask = {
        ...newTaskState,
        openNewTask,
        close: closeNewTask,
        create: createTask
    };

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
        noMatches:
            Boolean(searchTerm) &&
            projects.length === 0 &&
            todayTasks.length === 0 &&
            calendar.rows.length === 0,
        dailyMs,
        recentlyTimed: recentlyTimedTasks
    };

    const selectTaskFromProjects = useCallback(
        (task) => selectTask('projects', task),
        [selectTask]
    );

    const selectTaskFromRecentlyTimed = useCallback(
        (task) => selectTask('recently-timed', task),
        [selectTask]
    );

    const selectTaskFromToday = useCallback((task) => selectTask('today', task), [selectTask]);

    const pendingOpenRef = useRef(null);

    const focusTaskById = useCallback(
        (taskId) => {
            const task = tasks.find((candidate) => candidate.id === taskId);

            if (!task) {
                return false;
            }

            const section = isPinned(task.id)
                ? 'today'
                : recentlyTimedTasks.some((candidate) => candidate.id === task.id)
                  ? 'recently-timed'
                  : 'projects';

            setSelectedItem({ section, taskId: task.id });
            setSelectedTask(task);

            return true;
        },
        [tasks, isPinned, recentlyTimedTasks]
    );

    useEffect(
        () =>
            window.api?.alerts?.onOpenTask?.(({ organizationSlug, taskId }) => {
                if (organizationSlug === activeOrganizationSlug) {
                    if (!focusTaskById(taskId)) {
                        pendingOpenRef.current = { organizationSlug, taskId };
                    }

                    return;
                }

                pendingOpenRef.current = { organizationSlug, taskId };
                void window.api?.organizations?.setActive?.(organizationSlug);
            }),
        [activeOrganizationSlug, focusTaskById]
    );

    useEffect(() => {
        const pending = pendingOpenRef.current;

        if (!pending || pending.organizationSlug !== activeOrganizationSlug) {
            return;
        }

        if (focusTaskById(pending.taskId)) {
            pendingOpenRef.current = null;
        }
    }, [tasks, activeOrganizationSlug, focusTaskById]);

    const recentlyTimedIds = useMemo(
        () => (searchTerm || !recentlyTimedKey ? [] : recentlyTimedKey.split(',').map(Number)),
        [searchTerm, recentlyTimedKey]
    );

    const todayIds = todayTasks.map((task) => task.id);
    const todayIdsKey = todayIds.join(',');
    const projectIds = projects.flatMap((project) => project.tasks.map((task) => task.id));
    const projectIdsKey = projectIds.join(',');
    const calendarRowIdsKey = calendar.rows.map((row) => row.rowId).join(',');

    const visibleTaskIds = useMemo(() => {
        const pinnedIds = todayIdsKey ? todayIdsKey.split(',').map(Number) : [];
        const treeIds = projectIdsKey ? projectIdsKey.split(',').map(Number) : [];
        const calendarIds = calendarRowIdsKey ? calendarRowIdsKey.split(',') : [];

        return [...pinnedIds, ...recentlyTimedIds, ...treeIds, ...calendarIds];
    }, [todayIdsKey, recentlyTimedIds, projectIdsKey, calendarRowIdsKey]);

    const navigateTask = useCallback(
        (direction) => {
            if (visibleTaskIds.length === 0) {
                return false;
            }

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
            const listedCount = todayIds.length + recentlyTimedIds.length;

            if (nextIndex >= listedCount + projectIds.length) {
                setSelectedItem({ section: 'calendar', taskId });
                setSelectedTask(null);

                return true;
            }

            const section =
                nextIndex < todayIds.length
                    ? 'today'
                    : nextIndex < listedCount
                      ? 'recently-timed'
                      : 'projects';
            const task = tasks.find((candidate) => candidate.id === taskId);

            if (!task) {
                return true;
            }

            setSelectedItem({ section, taskId: task.id });
            setSelectedTask(task);

            return true;
        },
        [visibleTaskIds, todayIds.length, recentlyTimedIds, projectIds.length, tasks, selectedItem]
    );

    const taskSelection = {
        selectedItem,
        selectedTask,
        trackedTaskId,
        runningTaskId,
        autoExpandProjectId,
        selectTask: selectTaskFromProjects,
        selectRecentlyTimedTask: selectTaskFromRecentlyTimed,
        selectTodayTask: selectTaskFromToday,
        navigateTask
    };

    const usedTimeboxMs = useCallback(
        (task, counts = task.timebox?.counts ?? 'today') => {
            const fetched = fetchedTasks.find((candidate) => candidate.id === task.id) ?? task;

            return timeboxUsedMs(
                { counts },
                {
                    todayMs: dailyMs[task.id] ?? task.trackedSecondsToday * 1000,
                    trackedSecondsToday: fetched.trackedSecondsToday,
                    trackedSecondsAllTime: fetched.trackedSecondsAllTime ?? 0
                }
            );
        },
        [fetchedTasks, dailyMs]
    );

    const openTimebox = useCallback(
        (taskId) =>
            setTimeboxSheet({
                open: true,
                taskId: taskId ?? trackedTaskId ?? selectedTask?.id ?? pinnedTasks[0]?.id ?? null
            }),
        [trackedTaskId, selectedTask, pinnedTasks]
    );

    const closeTimebox = useCallback(
        () => setTimeboxSheet((current) => ({ ...current, open: false })),
        []
    );

    const confirm = useCallback(
        (toast) => {
            toasts?.push({ kind: 'confirmation', duration: 2400, ...toast });
        },
        [toasts]
    );

    const saveTimebox = useCallback(
        async (taskId, draft) => {
            const existing = tasks.find((task) => task.id === taskId)?.timebox ?? null;
            const save = existing ? window.api?.timebox?.update : window.api?.timebox?.create;
            const result = await Promise.resolve(
                save?.(activeOrganizationSlug, taskId, draft)
            ).catch(() => null);

            if (!result) {
                return { ok: false, error: { code: TIMEBOX_ERROR_CODE.UNKNOWN_ERROR } };
            }

            if (!result.ok) {
                if (existing && result.error.code === TIMEBOX_ERROR_CODE.NOT_FOUND) {
                    patchTask(taskId, { timebox: null });
                }

                return result;
            }

            patchTask(taskId, { timebox: result.timebox });
            setTimeboxSheet((current) => ({ ...current, open: false }));
            confirm(
                existing
                    ? { tone: 'success', title: t('Timebox updated') }
                    : {
                          tone: 'success',
                          title: t('Timebox set · {{duration}}', {
                              duration: formatTimeboxMinutes(result.timebox.limitSeconds / 60)
                          })
                      }
            );

            return result;
        },
        [tasks, activeOrganizationSlug, patchTask, confirm, t]
    );

    const removeTimebox = useCallback(
        async (taskId) => {
            const result = await Promise.resolve(
                window.api?.timebox?.remove?.(activeOrganizationSlug, taskId)
            ).catch(() => null);

            if (!result) {
                return { ok: false, error: { code: TIMEBOX_ERROR_CODE.UNKNOWN_ERROR } };
            }

            if (!result.ok) {
                return result;
            }

            patchTask(taskId, { timebox: null });
            setTimeboxSheet((current) => ({ ...current, open: false }));
            confirm({ tone: 'neutral', title: t('Timebox removed') });

            return result;
        },
        [activeOrganizationSlug, patchTask, confirm, t]
    );

    const trackingRef = useRef(trackingState);
    const toastsRef = useRef(toasts);
    const tRef = useRef(t);
    trackingRef.current = trackingState;
    toastsRef.current = toasts;
    tRef.current = t;

    useEffect(
        () =>
            window.api?.timebox?.onAlert?.((alert) => {
                const { title, body } = timeboxAlertText(alert, tRef.current);
                const isLimit = alert.kind === 'limit';
                const resumes = alert.paused;
                let id = null;

                const act = () => {
                    const current = trackingRef.current;

                    if (current?.task.id === alert.taskId) {
                        if (resumes && current.status === TRACKING_STATUS.PAUSED) {
                            void resume();
                        }

                        if (!resumes && current.status === TRACKING_STATUS.RUNNING) {
                            void pause();
                        }
                    }

                    if (id !== null) {
                        toastsRef.current?.dismiss(id);
                    }
                };

                toastsRef.current?.clear('confirmation');
                id =
                    toastsRef.current?.push({
                        kind: 'alert',
                        tone: isLimit ? 'warning' : 'neutral',
                        icon: isLimit ? AlarmClock : Hourglass,
                        title,
                        body,
                        action: { label: resumes ? 'Resume' : 'Pause', onClick: act },
                        duration: isLimit ? 0 : 8000
                    }) ?? null;
            }),
        [pause, resume]
    );

    const timebox = {
        sheet: timeboxSheet,
        open: openTimebox,
        close: closeTimebox,
        save: saveTimebox,
        remove: removeTimebox,
        usedMs: usedTimeboxMs
    };

    return {
        tracking: trackingWithSummaryToken,
        taskList,
        taskSelection,
        todayPlan,
        calendar,
        newTask,
        timebox,
        toasts: { items: toastItems, dismiss: dismissToast }
    };
}

export const TimerWorkspaceContext = createContext(null);

export const TimerWorkspaceProvider = TimerWorkspaceContext.Provider;

export const useTimerWorkspace = () => useContext(TimerWorkspaceContext);
