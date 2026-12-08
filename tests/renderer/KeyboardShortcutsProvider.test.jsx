import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useKeyboardShortcutsContext } from '@/renderer/contexts/KeyboardShortcutsProvider';
import { OrganizationsProvider } from '@/renderer/contexts/OrganizationsProvider';
import { TimerWorkspaceProvider } from '@/renderer/contexts/TimerWorkspaceProvider';
import { WithKeyboardShortcuts } from './test-utils/providers';

const PROJECT = { id: 7, name: 'Atlas' };
const TASK = { id: 41, title: 'Design review', project: PROJECT };

let shortcuts = null;

function Probe() {
    shortcuts = useKeyboardShortcutsContext();

    return null;
}

function buildValues({ slug = 'orbit-works', selectedTask = TASK, tracking = null } = {}) {
    return {
        organizations: { activeOrganizationSlug: slug },
        timerWorkspace: {
            tracking: {
                tracking,
                pause: vi.fn(),
                resume: vi.fn(),
                start: vi.fn().mockResolvedValue(undefined),
                switchTask: vi.fn().mockResolvedValue(undefined)
            },
            calendar: { select: vi.fn() },
            taskSelection: {
                selectedItem: selectedTask ? { taskId: selectedTask.id } : null,
                selectedTask,
                navigateTask: vi.fn()
            }
        }
    };
}

function renderShortcuts(values) {
    render(
        <OrganizationsProvider value={values.organizations}>
            <TimerWorkspaceProvider value={values.timerWorkspace}>
                <WithKeyboardShortcuts>
                    <Probe />
                </WithKeyboardShortcuts>
            </TimerWorkspaceProvider>
        </OrganizationsProvider>
    );

    return values;
}

describe('KeyboardShortcutsProvider', () => {
    beforeEach(() => {
        shortcuts = null;
        window.api = {
            webApp: { openTimeEdit: vi.fn().mockResolvedValue(undefined) },
            timeEntries: { openProject: vi.fn().mockResolvedValue(undefined) }
        };
    });

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('starts the focused task when nothing is running', async () => {
        const values = renderShortcuts(buildValues());

        await shortcuts.handleStartOrSwitchFocusedTask();

        expect(values.timerWorkspace.tracking.start).toHaveBeenCalledWith({
            organizationSlug: 'orbit-works',
            taskId: 41,
            taskTitle: 'Design review',
            projectName: 'Atlas'
        });
        expect(values.timerWorkspace.tracking.switchTask).not.toHaveBeenCalled();
    });

    it('switches to the focused task while another task runs', async () => {
        const values = renderShortcuts(buildValues({ tracking: { task: { id: 99 } } }));

        await shortcuts.handleStartOrSwitchFocusedTask();

        expect(values.timerWorkspace.tracking.switchTask).toHaveBeenCalledWith({
            organizationSlug: 'orbit-works',
            taskId: 41,
            taskTitle: 'Design review',
            projectName: 'Atlas'
        });
        expect(values.timerWorkspace.tracking.start).not.toHaveBeenCalled();
    });

    it('leaves the running task alone when it is already the focused one', async () => {
        const values = renderShortcuts(buildValues({ tracking: { task: { id: 41 } } }));

        await shortcuts.handleStartOrSwitchFocusedTask();

        expect(values.timerWorkspace.tracking.start).not.toHaveBeenCalled();
        expect(values.timerWorkspace.tracking.switchTask).not.toHaveBeenCalled();
    });

    it('does not start anything without a focused task', async () => {
        const values = renderShortcuts(buildValues({ selectedTask: null }));

        await shortcuts.handleStartOrSwitchFocusedTask();

        expect(values.timerWorkspace.tracking.start).not.toHaveBeenCalled();
        expect(values.timerWorkspace.tracking.switchTask).not.toHaveBeenCalled();
    });

    it('does not start anything without an active organization', async () => {
        const values = renderShortcuts(buildValues({ slug: null }));

        await shortcuts.handleStartOrSwitchFocusedTask();

        expect(values.timerWorkspace.tracking.start).not.toHaveBeenCalled();
        expect(values.timerWorkspace.tracking.switchTask).not.toHaveBeenCalled();
    });

    it('opens the time edit page for the focused task', () => {
        renderShortcuts(buildValues());

        shortcuts.handleOpenTimeEdit();

        expect(window.api.webApp.openTimeEdit).toHaveBeenCalledWith({
            organizationSlug: 'orbit-works',
            taskId: 41
        });
    });

    it('does not open the time edit page without a focused task or organization', () => {
        renderShortcuts(buildValues({ selectedTask: null }));
        shortcuts.handleOpenTimeEdit();

        cleanup();
        renderShortcuts(buildValues({ slug: null }));
        shortcuts.handleOpenTimeEdit();

        expect(window.api.webApp.openTimeEdit).not.toHaveBeenCalled();
    });

    it('opens the new task page in the project of the focused task', () => {
        renderShortcuts(buildValues());

        shortcuts.handleOpenTaskCreate();

        expect(window.api.timeEntries.openProject).toHaveBeenCalledWith('orbit-works', 7);
    });

    it('does not open the new task page without a focused task or organization', () => {
        renderShortcuts(buildValues({ selectedTask: null }));
        shortcuts.handleOpenTaskCreate();

        cleanup();
        renderShortcuts(buildValues({ slug: null }));
        shortcuts.handleOpenTaskCreate();

        expect(window.api.timeEntries.openProject).not.toHaveBeenCalled();
    });

    it('ignores the page shortcuts when the bridge lacks those pages', () => {
        delete window.api.webApp;
        delete window.api.timeEntries;
        renderShortcuts(buildValues());

        expect(() => {
            shortcuts.handleOpenTimeEdit();
            shortcuts.handleOpenTaskCreate();
        }).not.toThrow();
    });

    it('forwards sidebar commands to the mounted sidebar', () => {
        renderShortcuts(buildValues());
        const sidebar = {
            toggle: vi.fn(),
            openProfileMenu: vi.fn(),
            focusSearch: vi.fn()
        };
        shortcuts.sidebarRef.current = sidebar;

        shortcuts.toggleSidebar();
        shortcuts.openProfileMenu();
        shortcuts.focusSearch();

        expect(sidebar.toggle).toHaveBeenCalledTimes(1);
        expect(sidebar.openProfileMenu).toHaveBeenCalledTimes(1);
        expect(sidebar.focusSearch).toHaveBeenCalledTimes(1);
    });

    it('ignores sidebar commands before the sidebar mounts', () => {
        renderShortcuts(buildValues());

        expect(() => {
            shortcuts.toggleSidebar();
            shortcuts.openProfileMenu();
            shortcuts.focusSearch();
        }).not.toThrow();
    });
});
