import { Menu } from 'electron';
import type { BrowserWindow, MenuItemConstructorOptions } from 'electron';
import type { WorkspaceTask } from '@/contracts/organizations';
import type { TrackingSnapshot } from '@/contracts/tracking';
import { t } from '@/main/i18n';
import { seedDailyMs } from '@/main/services/tracking/daily-elapsed';
import type { ProjectGroup, SwitchTaskHandler, TrayMenuHandlers } from '@/main/types/tray';
import { groupTasksByProject, splitProjectTasks } from './groups';
import { loadTasks } from './tasks';
import { truncateTaskTitle, MAX_MENU_ITEM_TASK_TITLE_LENGTH } from './title';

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

function buildProjectGroupItems(
    group: ProjectGroup,
    snapshot: TrackingSnapshot,
    onSwitchTask: SwitchTaskHandler
): MenuItemConstructorOptions[] {
    const { visible, overflow } = splitProjectTasks(group, snapshot);

    const items: MenuItemConstructorOptions[] = [
        {
            label: truncateTaskTitle(group.name, MAX_MENU_ITEM_TASK_TITLE_LENGTH),
            enabled: false
        },
        ...visible.map((task) => buildTaskItem(task, snapshot, onSwitchTask))
    ];

    if (overflow.length > 0) {
        items.push({
            label: t('tray.moreCount', { count: overflow.length }),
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

        return [{ label: t('tray.unableToLoadTasks'), enabled: false }];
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
        { label: t('tray.openChronos'), click: () => handlers.onOpenWindow() },
        { type: 'separator' },
        ...(signedIn
            ? [
                  {
                      label: t('tray.signOut'),
                      click: () => handlers.onSignOut()
                  } as MenuItemConstructorOptions
              ]
            : []),
        { label: t('tray.quit'), click: () => handlers.onQuit() }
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
            { label: t('tray.noActiveSession'), enabled: false },
            ...trailingItems(handlers, signedIn)
        ]);
    }

    const pauseResumeLabel = t(snapshot.status === 'running' ? 'tray.pause' : 'tray.resume');
    const taskItems = await buildTaskListItems(snapshot, getWindow, handlers.onSwitchTask);

    return Menu.buildFromTemplate([
        { label: pauseResumeLabel, click: () => handlers.onPauseResume(snapshot) },
        { type: 'separator' },
        ...taskItems,
        ...trailingItems(handlers, signedIn)
    ]);
}
