import { useEffect, useRef } from 'react';
import useTrayElapsed from '@/renderer/hooks/use-tray-elapsed';
import TrayMenuItem from './TrayMenuItem';
import TraySeparator from './TraySeparator';
import TrayStatus from './TrayStatus';
import TrayTaskSection from './TrayTaskSection';

const ENABLED_ITEMS =
    '[role="menuitem"]:not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([aria-disabled="true"])';

export default function TrayMenu({ state, actions, onSearch }) {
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
                label="Today"
                rows={state.today}
                activeElapsedMs={elapsedMs}
                onPick={actions.pick}
            />
            <TrayTaskSection
                label="Recently timed"
                rows={state.recent}
                activeElapsedMs={elapsedMs}
                onPick={actions.pick}
            />
            {state.tasksUnavailable && (
                <>
                    <TraySeparator />
                    <TrayMenuItem aria-disabled="true">Unable to load tasks</TrayMenuItem>
                </>
            )}
            <TraySeparator />
            <TrayMenuItem shortcut="⌘F" onClick={onSearch}>
                Search projects &amp; tasks…
            </TrayMenuItem>
            <TrayMenuItem
                shortcut="⌘E"
                aria-disabled={!hasTask || undefined}
                onClick={hasTask ? actions.editTime : undefined}
            >
                Edit time…
            </TrayMenuItem>
            <TrayMenuItem shortcut="⌘O" onClick={actions.openWindow}>
                Open Chronos
            </TrayMenuItem>
            <TraySeparator />
            <TrayMenuItem shortcut="⌘," onClick={actions.openWindow}>
                Settings…
            </TrayMenuItem>
            {state.signedIn && <TrayMenuItem onClick={actions.signOut}>Sign out</TrayMenuItem>}
            <TrayMenuItem shortcut="⌘Q" onClick={actions.quit}>
                Quit Chronos
            </TrayMenuItem>
        </div>
    );
}
