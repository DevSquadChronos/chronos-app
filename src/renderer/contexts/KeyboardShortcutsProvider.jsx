import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import useKeyboardShortcuts from '@/renderer/hooks/use-keyboard-shortcuts';

export function useKeyboardShortcutsState() {
    const { activeOrganizationSlug } = useOrganizations();
    const { tracking: trackingSlice, taskSelection, calendar } = useTimerWorkspace();
    const { tracking, pause, resume, start, switchTask } = trackingSlice;
    const { select: selectCalendarRow } = calendar;
    const { selectedItem, selectedTask, navigateTask } = taskSelection;

    const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
    const [isShortcutsOverlayOpen, setIsShortcutsOverlayOpen] = useState(false);

    const sidebarRef = useRef(null);
    const toggleSidebar = useCallback(() => sidebarRef.current?.toggle(), []);
    const openProfileMenu = useCallback(() => sidebarRef.current?.openProfileMenu(), []);
    const focusSearch = useCallback(() => sidebarRef.current?.focusSearch(), []);

    const selectedTaskId = selectedItem?.taskId ?? null;

    const handleStartOrSwitchFocusedTask = useCallback(async () => {
        if (selectedItem?.section === 'calendar') {
            await selectCalendarRow({ id: selectedItem.taskId });

            return;
        }

        if (!selectedTask || !activeOrganizationSlug) {
            return;
        }

        if (tracking?.task.id === selectedTask.id) {
            return;
        }

        const input = {
            organizationSlug: activeOrganizationSlug,
            taskId: selectedTask.id,
            taskTitle: selectedTask.title,
            projectName: selectedTask.project.name
        };

        await (tracking ? switchTask(input) : start(input));
    }, [
        selectedItem,
        selectCalendarRow,
        selectedTask,
        activeOrganizationSlug,
        tracking,
        switchTask,
        start
    ]);

    const handleOpenTimeEdit = useCallback(() => {
        if (!selectedTask || !activeOrganizationSlug) {
            return;
        }

        void window.api?.webApp?.openTimeEdit({
            organizationSlug: activeOrganizationSlug,
            taskId: selectedTask.id
        });
    }, [selectedTask, activeOrganizationSlug]);

    const handleOpenTaskCreate = useCallback(() => {
        if (!selectedTask || !activeOrganizationSlug) {
            return;
        }

        void window.api?.timeEntries?.openProject(activeOrganizationSlug, selectedTask.project.id);
    }, [selectedTask, activeOrganizationSlug]);

    useKeyboardShortcuts({
        selectedTaskId,
        onNavigateTask: navigateTask,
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

    return {
        sidebarRef,
        toggleSidebar,
        openProfileMenu,
        focusSearch,
        isCommandPaletteOpen,
        setIsCommandPaletteOpen,
        isShortcutsOverlayOpen,
        setIsShortcutsOverlayOpen,
        handleStartOrSwitchFocusedTask,
        handleOpenTimeEdit,
        handleOpenTaskCreate
    };
}

export const KeyboardShortcutsContext = createContext(null);

export const KeyboardShortcutsProvider = KeyboardShortcutsContext.Provider;

export const useKeyboardShortcutsContext = () => useContext(KeyboardShortcutsContext);
