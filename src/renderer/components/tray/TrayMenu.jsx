import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import useTrayElapsed from '@/renderer/hooks/use-tray-elapsed';
import TrayMenuItem from './TrayMenuItem';
import TraySeparator from './TraySeparator';
import TrayStatus from './TrayStatus';
import TrayTaskSection from './TrayTaskSection';

const ENABLED_ITEMS =
    '[role="menuitem"]:not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([aria-disabled="true"])';

export default function TrayMenu({ state, actions, onSearch }) {
    const { t } = useTranslation();
    const menuRef = useRef(null);
    const elapsedMs = useTrayElapsed(state.session, state.status);
    const hasTask = Boolean(state.session || state.lastTask);

    useEffect(() => {
        menuRef.current?.focus();
    }, []);

    function handleKeyDown(event) {
        const items = Array.from(menuRef.current.querySelectorAll(ENABLED_ITEMS));
        const position = items.indexOf(document.activeElement);
        const targets = {
            ArrowDown: items[position + 1] ?? items[0],
            ArrowUp: position > 0 ? items[position - 1] : items.at(-1),
            Home: items[0],
            End: items.at(-1)
        };
        const target = targets[event.key];

        if (!target) {
            return;
        }

        event.preventDefault();
        target.focus();
    }

    return (
        <div
            ref={menuRef}
            role="menu"
            aria-label="Chronos"
            tabIndex={-1}
            onKeyDown={handleKeyDown}
            className="flex w-[280px] flex-col overflow-hidden rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-popup outline-none"
        >
            <TrayStatus
                status={state.status}
                session={state.session}
                elapsedMs={elapsedMs}
                workedTodayMs={state.workedTodayMs}
                lastTask={state.lastTask}
                actions={actions}
            />
            <TrayTaskSection
                label={t('tray.today')}
                rows={state.today}
                activeElapsedMs={elapsedMs}
                onPick={actions.pick}
            />
            <TrayTaskSection
                label={t('tray.recentlyTimed')}
                rows={state.recent}
                activeElapsedMs={elapsedMs}
                onPick={actions.pick}
            />
            {state.tasksUnavailable && (
                <>
                    <TraySeparator />
                    <TrayMenuItem aria-disabled="true">{t('tray.unableToLoadTasks')}</TrayMenuItem>
                </>
            )}
            <TraySeparator />
            <TrayMenuItem shortcut="⌘F" onClick={onSearch}>
                {t('tray.searchProjectsTasks')}
            </TrayMenuItem>
            <TrayMenuItem
                shortcut="⌘E"
                aria-disabled={!hasTask || undefined}
                onClick={hasTask ? actions.editTime : undefined}
            >
                {t('tray.editTime')}
            </TrayMenuItem>
            <TrayMenuItem shortcut="⌘O" onClick={actions.openWindow}>
                {t('tray.openChronos')}
            </TrayMenuItem>
            <TraySeparator />
            <TrayMenuItem shortcut="⌘," onClick={actions.openWindow}>
                {t('tray.settings')}
            </TrayMenuItem>
            {state.signedIn && (
                <TrayMenuItem onClick={actions.signOut}>{t('tray.signOut')}</TrayMenuItem>
            )}
            <TrayMenuItem shortcut="⌘Q" onClick={actions.quit}>
                {t('tray.quitChronos')}
            </TrayMenuItem>
        </div>
    );
}
