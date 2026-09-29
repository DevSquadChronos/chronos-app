import { Menu } from 'electron';
import type { BrowserWindow, MenuItemConstructorOptions } from 'electron';
import type { TrackingSnapshot } from '@/contracts/tracking';
import type { WorkspaceTask } from '@/contracts/organizations';
import { seedDailyMs } from '@/main/services/tracking/daily-elapsed';
import { loadTasks } from './tasks';
import { truncateTaskTitle, MAX_MENU_ITEM_TASK_TITLE_LENGTH } from './title';
import type { ProjectGroup, SwitchTaskHandler, TrayMenuHandlers } from '@/main/types/tray';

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
    snapshot: TrackingSnapshot,
    onSwitchTask: SwitchTaskHandler
): MenuItemConstructorOptions {
    const tracked = task.id === snapshot.task.id;
    const label = truncateTaskTitle(task.title, MAX_MENU_ITEM_TASK_TITLE_LENGTH);

    return tracked
        ? { label, type: 'checkbox', checked: true, enabled: false }
        : { label, click: () => onSwitchTask(task, snapshot) };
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
    snapshot: TrackingSnapshot,
    onSwitchTask: SwitchTaskHandler
): MenuItemConstructorOptions[] {
    const visible = previewTasks(group, snapshot);
    const visibleIds = new Set(visible.map((task) => task.id));
    const overflow = group.tasks.filter((task) => !visibleIds.has(task.id));

    const items: MenuItemConstructorOptions[] = [
        {
            label: truncateTaskTitle(group.name, MAX_MENU_ITEM_TASK_TITLE_LENGTH),
            enabled: false
        },
        ...visible.map((task) => buildTaskItem(task, snapshot, onSwitchTask))
    ];

    if (overflow.length > 0) {
        items.push({
            label: `More… (${overflow.length})`,
            submenu: overflow.map((task) => buildTaskItem(task, snapshot, onSwitchTask))
        });
    }

    return items;
}

async function buildTaskListItems(
    snapshot: TrackingSnapshot,
    getWindow: () => BrowserWindow | null,
    onSwitchTask: SwitchTaskHandler
): Promise<MenuItemConstructorOptions[]> {
    const result = await loadTasks(getWindow, snapshot.organizationSlug);

    if (!result.ok) {
        console.error('[tray] task list failed', result.error.code);
        return [{ label: 'Unable to load tasks', enabled: false }];
    }

    seedDailyMs(result.value, snapshot);

    return groupTasksByProject(result.value).flatMap(
        (group, index): MenuItemConstructorOptions[] => [
            ...(index > 0 ? [{ type: 'separator' } as const] : []),
            ...buildProjectGroupItems(group, snapshot, onSwitchTask)
        ]
    );
}

function trailingItems(
    handlers: TrayMenuHandlers,
    signedIn: boolean
): MenuItemConstructorOptions[] {
    return [
        { type: 'separator' },
        { label: 'Open Chronos', click: () => handlers.onOpenWindow() },
        { type: 'separator' },
        ...(signedIn
            ? [
                  {
                      label: 'Sign out',
                      click: () => handlers.onSignOut()
                  } as MenuItemConstructorOptions
              ]
            : []),
        { label: 'Quit', click: () => handlers.onQuit() }
    ];
}

export async function buildTrayMenu(
    snapshot: TrackingSnapshot | null,
    getWindow: () => BrowserWindow | null,
    handlers: TrayMenuHandlers,
    signedIn: boolean
): Promise<Menu> {
    if (!snapshot) {
        return Menu.buildFromTemplate([
            { label: 'No active session', enabled: false },
            ...trailingItems(handlers, signedIn)
        ]);
    }

    const pauseResumeLabel = snapshot.status === 'running' ? 'Pause' : 'Resume';
    const taskItems = await buildTaskListItems(snapshot, getWindow, handlers.onSwitchTask);

    return Menu.buildFromTemplate([
        { label: pauseResumeLabel, click: () => handlers.onPauseResume(snapshot) },
        { type: 'separator' },
        ...taskItems,
        ...trailingItems(handlers, signedIn)
    ]);
}
