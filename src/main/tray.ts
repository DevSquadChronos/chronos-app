import { Menu, Tray, nativeImage } from 'electron';
import type { BrowserWindow, MenuItemConstructorOptions, NativeImage } from 'electron';
import { resolve } from 'path';
import { getSnapshot, getTracking, pauseTracking, resumeTracking } from './services/tracking';
import { applyTrackingSwitch, applyTrackingTransition } from './ipc/tracking';
import { setTrayTrackingStateListener } from './ipc/tracking-events';
import { withSession } from './ipc/with-session';
import { listOrganizationTasks } from './services/workspace';
import type { TrackingSnapshot } from '../contracts/tracking';
import type { WorkspaceTask } from '../contracts/organizations';

const TICK_MS = 1000;
const ICON_STATE = { idle: 'idle', running: 'running', paused: 'paused' } as const;
type IconState = (typeof ICON_STATE)[keyof typeof ICON_STATE];

function loadIcon(state: IconState): NativeImage {
    const image = nativeImage.createFromPath(resolve(__dirname, 'tray', `${state}Template.png`));
    image.setTemplateImage(true);
    return image;
}

let icons: Record<IconState, NativeImage> | null = null;

function getIcons(): Record<IconState, NativeImage> {
    if (!icons) {
        icons = {
            idle: loadIcon(ICON_STATE.idle),
            running: loadIcon(ICON_STATE.running),
            paused: loadIcon(ICON_STATE.paused)
        };
    }

    return icons;
}

let tray: Tray | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;
let boundGetWindow: (() => BrowserWindow | null) | null = null;

function getWindow(): BrowserWindow | null {
    return boundGetWindow ? boundGetWindow() : null;
}

function formatElapsed(ms: number): string {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const pad = (value: number): string => value.toString().padStart(2, '0');

    return hours > 0
        ? `${hours}:${pad(minutes)}:${pad(seconds)}`
        : `${pad(minutes)}:${pad(seconds)}`;
}

function sessionElapsedMs(snapshot: TrackingSnapshot): number {
    if (snapshot.status === 'running' && snapshot.runningSince !== null) {
        return snapshot.accumulatedMs + Math.max(0, Date.now() - snapshot.runningSince);
    }

    return snapshot.accumulatedMs;
}

let dailyMs = new Map<number, number>();
let lastSession: { sessionId: string; taskId: number; elapsedMs: number } | null = null;

function noteSessionChange(snapshot: TrackingSnapshot | null): void {
    const currentSessionId = snapshot?.sessionId ?? null;

    if (lastSession && lastSession.sessionId !== currentSessionId) {
        dailyMs.set(
            lastSession.taskId,
            (dailyMs.get(lastSession.taskId) ?? 0) + lastSession.elapsedMs
        );
    }

    lastSession = snapshot
        ? {
              sessionId: snapshot.sessionId,
              taskId: snapshot.task.id,
              elapsedMs: sessionElapsedMs(snapshot)
          }
        : null;
}

function totalElapsedMs(snapshot: TrackingSnapshot): number {
    return (dailyMs.get(snapshot.task.id) ?? 0) + sessionElapsedMs(snapshot);
}

function seedDailyMs(tasks: WorkspaceTask[], snapshot: TrackingSnapshot): void {
    for (const task of tasks) {
        const trackedMs = task.trackedSecondsToday * 1000;

        dailyMs.set(
            task.id,
            task.id === snapshot.task.id
                ? Math.max(0, trackedMs - snapshot.accumulatedMs)
                : trackedMs
        );
    }
}

const MAX_TITLE_BAR_TASK_TITLE_LENGTH = 30;
const MAX_MENU_ITEM_TASK_TITLE_LENGTH = 36;

function truncateTaskTitle(title: string, maxLength: number): string {
    return title.length > maxLength ? `${title.slice(0, maxLength - 1)}…` : title;
}

function buildTitle(snapshot: TrackingSnapshot | null): string {
    if (!snapshot) return '';

    const taskTitle = truncateTaskTitle(snapshot.task.title, MAX_TITLE_BAR_TASK_TITLE_LENGTH);
    const elapsed = formatElapsed(totalElapsedMs(snapshot));

    return snapshot.status === 'paused'
        ? `${taskTitle} · ${elapsed} (paused)`
        : `${taskTitle} · ${elapsed}`;
}

function stopTicker(): void {
    if (!ticker) return;

    clearInterval(ticker);
    ticker = null;
}

function startTicker(): void {
    if (ticker) return;

    ticker = setInterval(refreshDisplay, TICK_MS);
}

function refreshDisplay(): void {
    if (!tray) return;

    const snapshot = getSnapshot();
    noteSessionChange(snapshot);

    const state: IconState = snapshot ? snapshot.status : ICON_STATE.idle;

    tray.setImage(getIcons()[state]);
    tray.setTitle(buildTitle(snapshot));

    if (state === ICON_STATE.running) {
        startTicker();
    } else {
        stopTicker();
    }
}

function handlePauseResume(snapshot: TrackingSnapshot): void {
    const transition = snapshot.status === 'running' ? pauseTracking : resumeTracking;
    const result = applyTrackingTransition(transition, getWindow);

    if (!result.ok) {
        console.error('[tray] transition failed', result.error.code);
    }

    refreshDisplay();
}

function handleSwitchTask(task: WorkspaceTask, snapshot: TrackingSnapshot): void {
    const session = getTracking();

    if (!session) return;

    const result = applyTrackingSwitch(
        {
            organizationSlug: snapshot.organizationSlug,
            taskId: task.id,
            taskTitle: task.title,
            projectName: task.project.name
        },
        session.memberId,
        getWindow
    );

    if (!result.ok) {
        console.error('[tray] transition failed', result.error.code);
    }

    refreshDisplay();
}

interface ProjectGroup {
    id: number;
    name: string;
    tasks: WorkspaceTask[];
}

function groupTasksByProject(tasks: WorkspaceTask[]): ProjectGroup[] {
    const groups: ProjectGroup[] = [];
    const byProjectId = new Map<number, ProjectGroup>();

    for (const task of tasks) {
        let group = byProjectId.get(task.project.id);

        if (!group) {
            group = { id: task.project.id, name: task.project.name, tasks: [] };
            byProjectId.set(group.id, group);
            groups.push(group);
        }

        group.tasks.push(task);
    }

    return groups;
}

function buildTaskItem(
    task: WorkspaceTask,
    snapshot: TrackingSnapshot
): MenuItemConstructorOptions {
    const tracked = task.id === snapshot.task.id;
    const label = truncateTaskTitle(task.title, MAX_MENU_ITEM_TASK_TITLE_LENGTH);

    return tracked
        ? { label, type: 'checkbox', checked: true, enabled: false }
        : { label, click: () => handleSwitchTask(task, snapshot) };
}

const TASKS_PER_PROJECT_PREVIEW = 3;

function previewTasks(group: ProjectGroup, snapshot: TrackingSnapshot): WorkspaceTask[] {
    const trackedIndex = group.tasks.findIndex((task) => task.id === snapshot.task.id);

    if (trackedIndex < TASKS_PER_PROJECT_PREVIEW) {
        return group.tasks.slice(0, TASKS_PER_PROJECT_PREVIEW);
    }

    return [...group.tasks.slice(0, TASKS_PER_PROJECT_PREVIEW - 1), group.tasks[trackedIndex]];
}

function buildProjectGroupItems(
    group: ProjectGroup,
    snapshot: TrackingSnapshot
): MenuItemConstructorOptions[] {
    const visible = previewTasks(group, snapshot);
    const visibleIds = new Set(visible.map((task) => task.id));
    const overflow = group.tasks.filter((task) => !visibleIds.has(task.id));

    const items: MenuItemConstructorOptions[] = [
        {
            label: truncateTaskTitle(group.name, MAX_MENU_ITEM_TASK_TITLE_LENGTH),
            enabled: false
        },
        ...visible.map((task) => buildTaskItem(task, snapshot))
    ];

    if (overflow.length > 0) {
        items.push({
            label: `More… (${overflow.length})`,
            submenu: overflow.map((task) => buildTaskItem(task, snapshot))
        });
    }

    return items;
}

async function buildTaskListItems(
    snapshot: TrackingSnapshot
): Promise<MenuItemConstructorOptions[]> {
    const result = await withSession(getWindow, (token) =>
        listOrganizationTasks(token, snapshot.organizationSlug)
    );

    if (!result.ok) {
        console.error('[tray] task list failed', result.error.code);
        return [{ label: 'Unable to load tasks', enabled: false }];
    }

    seedDailyMs(result.value, snapshot);

    return groupTasksByProject(result.value).flatMap(
        (group, index): MenuItemConstructorOptions[] => [
            ...(index > 0 ? [{ type: 'separator' } as const] : []),
            ...buildProjectGroupItems(group, snapshot)
        ]
    );
}

async function buildMenu(snapshot: TrackingSnapshot | null): Promise<Menu> {
    if (!snapshot) {
        return Menu.buildFromTemplate([{ label: 'No active session', enabled: false }]);
    }

    const pauseResumeLabel = snapshot.status === 'running' ? 'Pause' : 'Resume';
    const taskItems = await buildTaskListItems(snapshot);

    return Menu.buildFromTemplate([
        { label: pauseResumeLabel, click: () => handlePauseResume(snapshot) },
        { type: 'separator' },
        ...taskItems
    ]);
}

async function showMenu(): Promise<void> {
    if (!tray) return;

    const menu = await buildMenu(getSnapshot());
    tray.popUpContextMenu(menu);
}

export function initTray(windowAccessor: () => BrowserWindow | null): Tray {
    boundGetWindow = windowAccessor;
    tray = new Tray(getIcons().idle);
    tray.setToolTip('Chronos');
    tray.on('click', showMenu);

    setTrayTrackingStateListener(refreshDisplay);
    refreshDisplay();

    return tray;
}

export function destroyTray(): void {
    stopTicker();
    setTrayTrackingStateListener(null);

    if (tray) {
        tray.destroy();
        tray = null;
    }

    boundGetWindow = null;
    dailyMs = new Map();
    lastSession = null;
}
