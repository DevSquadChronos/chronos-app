import { useTranslation } from 'react-i18next';
import { TRAY_STATUS } from '@/contracts/tray';
import { formatDurationShort, formatElapsedCompact } from '@/renderer/lib/utils';
import TrayMenuItem from './TrayMenuItem';

function statusLabel(t, status, session) {
    if (!session) {
        return t('tray.noTimerRunning');
    }

    return status === TRAY_STATUS.PAUSED
        ? t('tray.pausedTask', { title: session.taskTitle })
        : session.taskTitle;
}

function TimerActions({ status, lastTask, actions }) {
    const { t } = useTranslation();

    if (status === TRAY_STATUS.RUNNING) {
        return (
            <>
                <TrayMenuItem shortcut="⌘P" onClick={actions.primary}>
                    {t('tray.pauseTimer')}
                </TrayMenuItem>
                <TrayMenuItem shortcut="⌘." onClick={actions.stop}>
                    {t('tray.stopTimer')}
                </TrayMenuItem>
            </>
        );
    }

    if (status === TRAY_STATUS.PAUSED) {
        return (
            <TrayMenuItem shortcut="⌘P" onClick={actions.primary}>
                {t('tray.resumeTimer')}
            </TrayMenuItem>
        );
    }

    if (!lastTask) {
        return null;
    }

    return (
        <TrayMenuItem shortcut="⌘P" onClick={actions.primary}>
            <span className="min-w-0 flex-1 truncate">
                {t('tray.startTask', { title: lastTask.title })}
            </span>
        </TrayMenuItem>
    );
}

export default function TrayStatus({
    status,
    session,
    elapsedMs,
    workedTodayMs,
    lastTask,
    actions
}) {
    const { t } = useTranslation();
    const openMs = session ? elapsedMs - session.dailyBaselineMs - session.durationMs : 0;

    return (
        <>
            <div
                data-testid="tray-status"
                className="flex h-7 items-center gap-3 px-2.5 text-[13px] font-semibold text-popover-foreground"
            >
                <span className="min-w-0 flex-1 truncate">{statusLabel(t, status, session)}</span>
                {session && (
                    <span role="timer" className="shrink-0 tabular-nums">
                        {formatElapsedCompact(elapsedMs)}
                    </span>
                )}
            </div>
            <TimerActions status={status} lastTask={lastTask} actions={actions} />
            <div
                data-testid="worked-today"
                className="flex h-6 items-center justify-between gap-3 px-2.5 text-[13px] text-muted-foreground"
            >
                <span>{t('tray.workedToday')}</span>
                <span className="tabular-nums">
                    {formatDurationShort(workedTodayMs + openMs) || '0m'}
                </span>
            </div>
        </>
    );
}
