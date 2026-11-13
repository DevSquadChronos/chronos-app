import { useEffect } from 'react';
import { TRACKING_STATUS } from '@/contracts/tracking';
import { isSyntheticMenuOpenEvent } from '@/renderer/lib/synthetic-menu-open';

function isTypingTarget(element) {
    if (!element) {
        return false;
    }

    return (
        element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.isContentEditable
    );
}

export default function useKeyboardShortcuts({
    selectedTaskId,
    onNavigateTask,
    onFocusSearch,
    tracking,
    onStart,
    onPause,
    onResume,
    onOpenTimeEdit,
    onOpenTaskCreate,
    onToggleSidebar,
    onOpenProfileMenu,
    isCommandPaletteOpen,
    onCommandPaletteOpenChange,
    isShortcutsOverlayOpen,
    onShortcutsOverlayOpenChange
}) {
    useEffect(() => {
        function handleKeyDown(event) {
            if (event.defaultPrevented) {
                return;
            }

            if (isSyntheticMenuOpenEvent(event)) {
                return;
            }

            const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
            const withModifier = event.metaKey || event.ctrlKey;

            if (withModifier && key === 'k') {
                event.preventDefault();
                onCommandPaletteOpenChange(!isCommandPaletteOpen);

                return;
            }

            if (withModifier && key === '[') {
                event.preventDefault();
                onToggleSidebar();

                return;
            }

            if (withModifier) {
                return;
            }

            if (key === 'Escape') {
                if (isCommandPaletteOpen) {
                    onCommandPaletteOpenChange(false);

                    return;
                }

                if (isShortcutsOverlayOpen) {
                    onShortcutsOverlayOpenChange(false);

                    return;
                }

                if (isTypingTarget(document.activeElement)) {
                    document.activeElement.blur();
                }

                return;
            }

            if (isCommandPaletteOpen || isShortcutsOverlayOpen) {
                if (isShortcutsOverlayOpen && key === '?') {
                    onShortcutsOverlayOpenChange(false);
                }

                return;
            }

            if (isTypingTarget(document.activeElement)) {
                return;
            }

            switch (key) {
                case '/':
                    event.preventDefault();
                    onFocusSearch();

                    return;

                case '?':
                    onShortcutsOverlayOpenChange(true);

                    return;

                case 'ArrowUp':
                case 'ArrowDown':
                    if (onNavigateTask(key === 'ArrowDown' ? 'down' : 'up')) {
                        event.preventDefault();
                    }

                    return;

                case 'Enter':
                    if (selectedTaskId === null) {
                        return;
                    }

                    event.preventDefault();
                    onStart();

                    return;

                case ' ':
                    if (!tracking) {
                        return;
                    }

                    event.preventDefault();

                    if (tracking.status === TRACKING_STATUS.RUNNING) {
                        onPause();
                    } else {
                        onResume();
                    }

                    return;

                case 'e': {
                    const activeTaskId = selectedTaskId ?? tracking?.task.id ?? null;

                    if (activeTaskId === null) {
                        return;
                    }

                    onOpenTimeEdit();

                    return;
                }

                case 'c':
                    onOpenTaskCreate();

                    return;

                case 'p':
                    onOpenProfileMenu();

                    return;

                default:
                    return;
            }
        }

        window.addEventListener('keydown', handleKeyDown);

        return () => window.removeEventListener('keydown', handleKeyDown);
    });
}
