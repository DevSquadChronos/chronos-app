import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { TRACKING_SYNC_STATE } from '@/contracts/tracking';
import { formatZonedDate } from '@/helpers/timezone';
import CommandPalette from '@/renderer/components/command-palette/CommandPalette';
import ShortcutsOverlay from '@/renderer/components/shortcuts/ShortcutsOverlay';
import Sidebar from '@/renderer/components/sidebar/Sidebar';
import StatCards from '@/renderer/components/timer/StatCards';
import SystemMessagePill from '@/renderer/components/timer/SystemMessagePill';
import TimeboxSheet from '@/renderer/components/timer/TimeboxSheet';
import TimelineTable from '@/renderer/components/timer/TimelineTable';
import TimerPanel from '@/renderer/components/timer/TimerPanel';
import UnmonitoredFoldersNotice from '@/renderer/components/timer/UnmonitoredFoldersNotice';
import WorkspaceToasts from '@/renderer/components/timer/WorkspaceToasts';
import { useKeyboardShortcutsContext } from '@/renderer/contexts/KeyboardShortcutsProvider';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import useDayKey from '@/renderer/hooks/use-day-key';
import { localeTag } from '@/renderer/lib/locale';
import { TrustedDate } from '@/renderer/lib/trusted-clock';

function PageHeader() {
    const { t, i18n } = useTranslation();

    useDayKey();

    const today = formatZonedDate(
        new TrustedDate(),
        {
            weekday: 'long',
            month: 'short',
            day: 'numeric'
        },
        undefined,
        localeTag(i18n.language)
    );

    return (
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
            <div className="min-w-0">
                <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.02em] text-ink">
                    {t('Time Tracker')}
                </h1>
                <p className="mt-1 text-sm text-ink-body">
                    {t('Track your work without interrupting your workflow.')}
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
        if (tracking?.syncState !== TRACKING_SYNC_STATE.SYNCED) {
            return;
        }

        if (readSessionRef.current === tracking.sessionId) {
            return;
        }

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
