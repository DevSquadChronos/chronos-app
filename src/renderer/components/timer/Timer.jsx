import { useEffect, useRef } from 'react';
import TimerPanel from '@/renderer/components/timer/TimerPanel';
import StatCards from '@/renderer/components/timer/StatCards';
import TimelineTable from '@/renderer/components/timer/TimelineTable';
import Sidebar from '@/renderer/components/sidebar/Sidebar';
import CommandPalette from '@/renderer/components/command-palette/CommandPalette';
import ShortcutsOverlay from '@/renderer/components/shortcuts/ShortcutsOverlay';
import useTrackingContext from '@/renderer/hooks/use-tracking-context';
import useTaskList from '@/renderer/hooks/use-task-list';
import useKeyboardShortcutsContext from '@/renderer/hooks/use-keyboard-shortcuts-context';
import { TRACKING_SYNC_STATE } from '@/contracts/tracking';

export default function Timer() {
    const { tracking } = useTrackingContext();
    const { retry: retryTasks } = useTaskList();
    const { sidebarRef } = useKeyboardShortcutsContext();

    const readSessionRef = useRef(null);

    useEffect(() => {
        if (tracking?.syncState !== TRACKING_SYNC_STATE.SYNCED) return;
        if (readSessionRef.current === tracking.sessionId) return;

        readSessionRef.current = tracking.sessionId;
        retryTasks();
    }, [tracking, retryTasks]);

    return (
        <div className="flex h-full min-h-0 w-full">
            <Sidebar ref={sidebarRef} />

            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
                    <TimerPanel />

                    <StatCards />

                    <TimelineTable />
                </div>
            </div>

            <CommandPalette />
            <ShortcutsOverlay />
        </div>
    );
}
