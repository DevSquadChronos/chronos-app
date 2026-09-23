import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TopBar from '@/components/layout/TopBar';
import WorkspaceBar from '@/components/layout/WorkspaceBar';
import Sidebar from '@/components/sidebar/Sidebar';
import CommandPalette from '@/components/command-palette/CommandPalette';
import ShortcutsOverlay from '@/components/shortcuts/ShortcutsOverlay';
import useTracking from '@/hooks/use-tracking';
import useScreenshotWarning from '@/hooks/use-screenshot-warning';
import useSyncStatus from '@/hooks/use-sync-status';
import useKeyboardShortcuts from '@/hooks/use-keyboard-shortcuts';
import {
    filterTasksForTree,
    getRecentlyTimedTasks,
    groupTasksByProject
} from '@/screens/task-grouping';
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
    const [selectedItem, setSelectedItem] = useState(null);
    const [search, setSearch] = useState('');
    const [reloadToken, setReloadToken] = useState(0);
    const [dailyMs, setDailyMs] = useState({});
    const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
    const [isShortcutsOverlayOpen, setIsShortcutsOverlayOpen] = useState(false);

    const searchInputRef = useRef(null);
    const trackedTaskIdRef = useRef(null);
    const syncedSessionMsRef = useRef(0);
    const readSessionRef = useRef(null);
    const openSessionRef = useRef(null);
    const loadedOrganizationSlugRef = useRef(null);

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
    const sidebarRef = useRef(null);
    const toggleSidebar = useCallback(() => sidebarRef.current?.toggle(), []);
    const openProfileMenu = useCallback(() => sidebarRef.current?.openProfileMenu(), []);
    const focusSearch = useCallback(() => sidebarRef.current?.focusSearch(), []);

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
        setSelectedItem(null);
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

    const searchTerm = search.trim();
    const visibleTasks = searchTerm ? filterTasksForTree(tasks, searchTerm) : tasks;
    const projects = groupTasksByProject(visibleTasks);
    const selectedTaskId = selectedItem?.taskId ?? null;
    const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? null;
    const trackedTaskId = tracking?.task.id ?? null;
    const autoExpandProjectId = selectedTask?.project.id ?? null;
    const trackedTotalMs = (dailyMs[trackedTaskId] ?? 0) + elapsedMs;
    const displayDailyMs =
        trackedTaskId === null ? dailyMs : { ...dailyMs, [trackedTaskId]: trackedTotalMs };

    const selectTask = useCallback(
        (section, taskId) => {
            const picked = tasks.find((task) => task.id === taskId);

            setSelectedItem({ section, taskId });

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

    const selectTaskFromProjects = useCallback(
        (taskId) => selectTask('projects', taskId),
        [selectTask]
    );

    const selectTaskFromRecentlyTimed = useCallback(
        (taskId) => selectTask('recently-timed', taskId),
        [selectTask]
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

    async function handleStartOrSwitchFocusedTask() {
        if (!selectedTask || !activeOrganizationSlug) return;
        if (tracking?.task.id === selectedTask.id) return;

        const input = {
            organizationSlug: activeOrganizationSlug,
            taskId: selectedTask.id,
            taskTitle: selectedTask.title,
            projectName: selectedTask.project.name
        };

        await (tracking ? switchTask(input) : start(input));
    }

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

    const selectTaskFromKeyboard = useCallback(
        (taskId, index) => {
            setSelectedItem({
                section: index < recentlyTimedIds.length ? 'recently-timed' : 'projects',
                taskId
            });
        },
        [recentlyTimedIds]
    );

    const activeTaskForWebApp =
        selectedTask ?? tasks.find((task) => task.id === trackedTaskId) ?? null;

    async function handleOpenTimeEdit() {
        if (!activeTaskForWebApp || !activeOrganizationSlug) return;

        await window.api?.webApp.openTimeEdit({
            organizationSlug: activeOrganizationSlug,
            taskId: activeTaskForWebApp.id
        });
    }

    async function handleOpenTaskCreate() {
        if (!activeOrganizationSlug) return;

        await window.api?.webApp.openTaskCreate({ organizationSlug: activeOrganizationSlug });
    }

    const commandActions = [
        {
            id: 'focus-search',
            label: 'Focus search',
            shortcutHint: '/',
            onRun: focusSearch
        },
        {
            id: 'start-tracking',
            label: 'Start selected task',
            shortcutHint: 'Enter',
            disabled: !selectedTask || tracking?.task.id === selectedTask?.id,
            onRun: handleStartOrSwitchFocusedTask
        },
        {
            id: 'pause-tracking',
            label: 'Pause current task',
            shortcutHint: 'Space',
            disabled: tracking?.status !== TRACKING_STATUS.RUNNING,
            onRun: pause
        },
        {
            id: 'resume-tracking',
            label: 'Resume current task',
            shortcutHint: 'Space',
            disabled: tracking?.status !== TRACKING_STATUS.PAUSED,
            onRun: resume
        },
        {
            id: 'edit-time',
            label: "Edit selected task's time (web app)",
            shortcutHint: 'e',
            disabled: !activeTaskForWebApp,
            onRun: handleOpenTimeEdit
        },
        {
            id: 'create-task',
            label: 'Create new task (web app)',
            shortcutHint: 'c',
            onRun: handleOpenTaskCreate
        },
        {
            id: 'toggle-theme',
            label: dark ? 'Switch to light mode' : 'Switch to dark mode',
            onRun: onToggleDark
        },
        {
            id: 'toggle-sidebar',
            label: 'Toggle sidebar',
            shortcutHint: '⌘/Ctrl+[',
            onRun: toggleSidebar
        },
        {
            id: 'open-profile-menu',
            label: 'Open profile menu',
            shortcutHint: 'p',
            onRun: openProfileMenu
        }
    ];

    useKeyboardShortcuts({
        visibleTaskIds,
        selectedTaskId,
        onSelectTask: selectTaskFromKeyboard,
        onFocusSearch: focusSearch,
        tracking,
        onStart: handleStartOrSwitchFocusedTask,
        onPause: pause,
        onResume: resume,
        onOpenTimeEdit: handleOpenTimeEdit,
        onOpenTaskCreate: handleOpenTaskCreate,
        onToggleSidebar: toggleSidebar,
        onOpenProfileMenu: openProfileMenu,
        isCommandPaletteOpen,
        onCommandPaletteOpenChange: setIsCommandPaletteOpen,
        isShortcutsOverlayOpen,
        onShortcutsOverlayOpenChange: setIsShortcutsOverlayOpen
    });

    return (
        <div className="flex h-full min-h-0 w-full">
            <Sidebar
                ref={sidebarRef}
                searchInputRef={searchInputRef}
                organizations={organizations}
                activeOrganizationId={activeOrganizationId}
                onSelectOrganization={setActiveOrganizationId}
                tasks={tasks}
                tasksStatus={tasksStatus}
                tasksError={tasksError}
                projects={projects}
                search={search}
                searchTerm={searchTerm}
                onSearchChange={setSearch}
                autoExpandProjectId={autoExpandProjectId}
                selectedItem={selectedItem}
                trackedTaskId={trackedTaskId}
                dailyMs={displayDailyMs}
                onSelectTask={selectTaskFromProjects}
                onSelectRecentlyTimedTask={selectTaskFromRecentlyTimed}
                onRetry={() => setReloadToken((token) => token + 1)}
                email={email}
                name={name}
                avatar={avatar}
                dark={dark}
                onToggleDark={onToggleDark}
                onSignedOut={onSignedOut}
            />

            <div className="flex min-w-0 flex-1 flex-col">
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
                    <WorkspaceBar email={email} />
                </div>

                <div className="min-h-0 flex-1" />
            </div>

            <CommandPalette
                open={isCommandPaletteOpen}
                onOpenChange={setIsCommandPaletteOpen}
                actions={commandActions}
            />
            <ShortcutsOverlay
                open={isShortcutsOverlayOpen}
                onOpenChange={setIsShortcutsOverlayOpen}
            />
        </div>
    );
}
