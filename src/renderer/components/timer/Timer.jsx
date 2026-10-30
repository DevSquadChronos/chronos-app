import { useEffect, useRef } from 'react';
import TimerPanel from '@/renderer/components/timer/TimerPanel';
import StatCards from '@/renderer/components/timer/StatCards';
import TimelineTable from '@/renderer/components/timer/TimelineTable';
import UnmonitoredFoldersNotice from '@/renderer/components/timer/UnmonitoredFoldersNotice';
import Sidebar from '@/renderer/components/sidebar/Sidebar';
import CommandPalette from '@/renderer/components/command-palette/CommandPalette';
import ShortcutsOverlay from '@/renderer/components/shortcuts/ShortcutsOverlay';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { useKeyboardShortcutsContext } from '@/renderer/contexts/KeyboardShortcutsProvider';
import { TRACKING_SYNC_STATE } from '@/contracts/tracking';

export default function Timer() {
    const { tracking: trackingSlice, taskList } = useTimerWorkspace();
    const { tracking } = trackingSlice;
    const { retry: retryTasks } = taskList;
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
                    <UnmonitoredFoldersNotice />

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
