import { createContext, useCallback, useRef, useState } from 'react';
import useOrganizationsContext from '@/renderer/hooks/use-organizations-context';
import useTrackingContext from '@/renderer/hooks/use-tracking-context';
import useTaskSelection from '@/renderer/hooks/use-task-selection';
import useKeyboardShortcuts from '@/renderer/hooks/use-keyboard-shortcuts';

export const KeyboardShortcutsContext = createContext(null);

export default function KeyboardShortcutsProvider({ children }) {
    const { activeOrganizationSlug } = useOrganizationsContext();
    const { tracking, pause, resume, start, switchTask } = useTrackingContext();
    const { selectedItem, selectedTask, navigateTask } = useTaskSelection();

    const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
    const [isShortcutsOverlayOpen, setIsShortcutsOverlayOpen] = useState(false);

    const sidebarRef = useRef(null);
    const toggleSidebar = useCallback(() => sidebarRef.current?.toggle(), []);
    const openProfileMenu = useCallback(() => sidebarRef.current?.openProfileMenu(), []);
    const focusSearch = useCallback(() => sidebarRef.current?.focusSearch(), []);

    const selectedTaskId = selectedItem?.taskId ?? null;

    const handleStart = useCallback(async () => {
        if (!selectedTask || !activeOrganizationSlug) return;

        await start({
            organizationSlug: activeOrganizationSlug,
            taskId: selectedTask.id,
            taskTitle: selectedTask.title,
            projectName: selectedTask.project.name
        });
    }, [selectedTask, activeOrganizationSlug, start]);

    const handleStartOrSwitchFocusedTask = useCallback(async () => {
        if (!selectedTask || !activeOrganizationSlug) return;
        if (tracking?.task.id === selectedTask.id) return;

        const input = {
            organizationSlug: activeOrganizationSlug,
            taskId: selectedTask.id,
            taskTitle: selectedTask.title,
            projectName: selectedTask.project.name
        };

        await (tracking ? switchTask(input) : start(input));
    }, [selectedTask, activeOrganizationSlug, tracking, switchTask, start]);

    const handleOpenTimeEdit = useCallback(() => {
        if (!selectedTask || !activeOrganizationSlug) return;

        void window.api?.timeEntries?.openProject(activeOrganizationSlug, selectedTask.project.id);
    }, [selectedTask, activeOrganizationSlug]);

    const handleOpenTaskCreate = useCallback(() => {
        if (!selectedTask || !activeOrganizationSlug) return;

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

    return (
        <KeyboardShortcutsContext.Provider
            value={{
                sidebarRef,
                toggleSidebar,
                openProfileMenu,
                focusSearch,
                isCommandPaletteOpen,
                setIsCommandPaletteOpen,
                isShortcutsOverlayOpen,
                setIsShortcutsOverlayOpen,
                handleStart,
                handleStartOrSwitchFocusedTask,
                handleOpenTimeEdit,
                handleOpenTaskCreate
            }}
        >
            {children}
        </KeyboardShortcutsContext.Provider>
    );
}
