import { useTranslation } from 'react-i18next';
import { TRACKING_STATUS } from '@/contracts/tracking';
import {
    CommandDialog,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
    CommandShortcut
} from '@/renderer/components/ui/command';
import { useColorScheme } from '@/renderer/contexts/ColorSchemeProvider';
import { useKeyboardShortcutsContext } from '@/renderer/contexts/KeyboardShortcutsProvider';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';

export default function CommandPalette() {
    const { t } = useTranslation();
    const { preference, systemDark, setPreference } = useColorScheme();
    const { tracking: trackingSlice, taskSelection } = useTimerWorkspace();
    const { tracking, pause, resume } = trackingSlice;
    const { selectedTask } = taskSelection;
    const {
        toggleSidebar,
        openProfileMenu,
        focusSearch,
        isCommandPaletteOpen,
        setIsCommandPaletteOpen,
        handleStartOrSwitchFocusedTask,
        handleOpenTimeEdit,
        handleOpenTaskCreate
    } = useKeyboardShortcutsContext();

    const actions = [
        {
            id: 'focus-search',
            label: t('commandPalette.focusSearch'),
            shortcutHint: '/',
            onRun: focusSearch
        },
        {
            id: 'start-tracking',
            label: t('commandPalette.startSelectedTask'),
            shortcutHint: 'Enter',
            disabled: !selectedTask || tracking?.task.id === selectedTask?.id,
            onRun: handleStartOrSwitchFocusedTask
        },
        {
            id: 'pause-tracking',
            label: t('commandPalette.pauseCurrentTask'),
            shortcutHint: 'Space',
            disabled: tracking?.status !== TRACKING_STATUS.RUNNING,
            onRun: pause
        },
        {
            id: 'resume-tracking',
            label: t('commandPalette.resumeCurrentTask'),
            shortcutHint: 'Space',
            disabled: tracking?.status !== TRACKING_STATUS.PAUSED,
            onRun: resume
        },
        {
            id: 'edit-time',
            label: t('commandPalette.editTime'),
            shortcutHint: 'e',
            disabled: !selectedTask,
            onRun: handleOpenTimeEdit
        },
        {
            id: 'create-task',
            label: t('commandPalette.createTask'),
            shortcutHint: 'c',
            disabled: !selectedTask,
            onRun: handleOpenTaskCreate
        },
        {
            id: 'theme-light',
            label: t('commandPalette.useLightTheme'),
            disabled: preference === 'light',
            onRun: () => setPreference('light')
        },
        {
            id: 'theme-dark',
            label: t('commandPalette.useDarkTheme'),
            disabled: preference === 'dark',
            onRun: () => setPreference('dark')
        },
        {
            id: 'theme-system',
            label: t('commandPalette.useSystemTheme', {
                mode: systemDark ? t('theme.modeDark') : t('theme.modeLight')
            }),
            disabled: preference === 'system',
            onRun: () => setPreference('system')
        },
        {
            id: 'toggle-sidebar',
            label: t('commandPalette.toggleSidebar'),
            shortcutHint: '⌘/Ctrl+[',
            onRun: toggleSidebar
        },
        {
            id: 'open-profile-menu',
            label: t('commandPalette.openProfileMenu'),
            shortcutHint: 'p',
            onRun: openProfileMenu
        }
    ];

    return (
        <CommandDialog open={isCommandPaletteOpen} onOpenChange={setIsCommandPaletteOpen}>
            <CommandInput placeholder={t('commandPalette.searchPlaceholder')} />
            <CommandList>
                <CommandEmpty>{t('commandPalette.empty')}</CommandEmpty>
                <CommandGroup>
                    {actions.map((action) => (
                        <CommandItem
                            key={action.id}
                            value={action.id}
                            disabled={action.disabled}
                            onSelect={() => {
                                if (action.disabled) {
                                    return;
                                }

                                setIsCommandPaletteOpen(false);
                                action.onRun();
                            }}
                        >
                            {action.label}
                            {action.shortcutHint && (
                                <CommandShortcut>{action.shortcutHint}</CommandShortcut>
                            )}
                        </CommandItem>
                    ))}
                </CommandGroup>
            </CommandList>
        </CommandDialog>
    );
}
