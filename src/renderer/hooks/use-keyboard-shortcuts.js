import { useEffect, useRef } from 'react';
import { TRACKING_STATUS } from '../../contracts/tracking';

function isTypingTarget(element) {
    if (!element) return false;

    return (
        element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.isContentEditable
    );
}

export default function useKeyboardShortcuts({
    visibleTaskIds,
    selectedTaskId,
    onSelectTask,
    searchInputRef,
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
    const lastIndexRef = useRef(-1);

    useEffect(() => {
        function handleKeyDown(event) {
            if (event.defaultPrevented) return;

            const isCommandPaletteKey =
                (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';

            if (isCommandPaletteKey) {
                event.preventDefault();
                onCommandPaletteOpenChange(!isCommandPaletteOpen);
                return;
            }

            if ((event.metaKey || event.ctrlKey) && event.key === '[') {
                event.preventDefault();
                onToggleSidebar();
                return;
            }

            if (event.key === 'Escape') {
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
                if (isShortcutsOverlayOpen && event.key === '?') {
                    onShortcutsOverlayOpenChange(false);
                }
                return;
            }

            if (isTypingTarget(document.activeElement)) return;

            switch (event.key) {
                case '/':
                    event.preventDefault();
                    searchInputRef?.current?.focus();
                    return;

                case '?':
                    onShortcutsOverlayOpenChange(true);
                    return;

                case 'ArrowUp':
                case 'ArrowDown': {
                    if (visibleTaskIds.length === 0) return;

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
                    const isDown = event.key === 'ArrowDown';
                    const nextIndex =
                        currentIndex === -1
                            ? isDown
                                ? 0
                                : visibleTaskIds.length - 1
                            : (currentIndex + (isDown ? 1 : -1) + visibleTaskIds.length) %
                              visibleTaskIds.length;

                    lastIndexRef.current = nextIndex;
                    event.preventDefault();
                    onSelectTask(visibleTaskIds[nextIndex], nextIndex);
                    return;
                }

                case 'Enter':
                    if (selectedTaskId === null) return;
                    onStart();
                    return;

                case ' ':
                    if (!tracking) return;
                    event.preventDefault();
                    if (tracking.status === TRACKING_STATUS.RUNNING) onPause();
                    else onResume();
                    return;

                case 'e':
                case 'E': {
                    const activeTaskId = selectedTaskId ?? tracking?.task.id ?? null;
                    if (activeTaskId === null) return;
                    onOpenTimeEdit();
                    return;
                }

                case 'c':
                case 'C':
                    onOpenTaskCreate();
                    return;

                case 'p':
                case 'P':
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
