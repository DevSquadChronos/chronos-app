import { useEffect, useRef } from 'react';
import TimerPanel from '@/renderer/components/timer/TimerPanel';
import StatCards from '@/renderer/components/timer/StatCards';
import TimelineTable from '@/renderer/components/timer/TimelineTable';
import TimeboxSheet from '@/renderer/components/timer/TimeboxSheet';
import WorkspaceToasts from '@/renderer/components/timer/WorkspaceToasts';
import UnmonitoredFoldersNotice from '@/renderer/components/timer/UnmonitoredFoldersNotice';
import SystemMessagePill from '@/renderer/components/timer/SystemMessagePill';
import Sidebar from '@/renderer/components/sidebar/Sidebar';
import CommandPalette from '@/renderer/components/command-palette/CommandPalette';
import ShortcutsOverlay from '@/renderer/components/shortcuts/ShortcutsOverlay';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { useKeyboardShortcutsContext } from '@/renderer/contexts/KeyboardShortcutsProvider';
import useDayKey from '@/renderer/hooks/use-day-key';
import { TrustedDate } from '@/renderer/lib/trusted-clock';
import { TRACKING_SYNC_STATE } from '@/contracts/tracking';

function PageHeader() {
    useDayKey();

    const today = new TrustedDate().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric'
    });

    return (
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
            <div className="min-w-0">
                <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.02em] text-ink">
                    Time Tracker
                </h1>
                <p className="mt-1 text-sm text-ink-body">
                    Track your work without interrupting your workflow.
                </p>
            </div>
            <p className="text-sm font-semibold text-ink-muted">{today}</p>
        </header>
    );
}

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
                <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto py-7 pr-9 pl-5 [&>*]:shrink-0">
                    <PageHeader />

                    <UnmonitoredFoldersNotice />

                    <SystemMessagePill />

                    <TimerPanel />

                    <StatCards />

                    <TimelineTable />
                </div>
            </div>

            <TimeboxSheet />
            <CommandPalette />
            <ShortcutsOverlay />
            <WorkspaceToasts />
        </div>
    );
}
