import { TRACKING_ERROR_CODE, TRACKING_STATUS, TRACKING_SYNC_STATE } from '@/contracts/tracking';
import TimeboxButton from '@/renderer/components/timer/TimeboxButton';
import TimerControl from '@/renderer/components/timer/TimerControl';
import TimerDisplay from '@/renderer/components/timer/TimerDisplay';
import TimerStatusBadge from '@/renderer/components/timer/TimerStatusBadge';
import UserAvatar from '@/renderer/components/ui/user-avatar';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import useScreenshotWarning from '@/renderer/hooks/use-screenshot-warning';
import useSyncStatus from '@/renderer/hooks/use-sync-status';
import { TIMER_STATUS } from '@/renderer/lib/status';
import { cn } from '@/renderer/lib/utils';

const ERROR_MESSAGES = {
    [TRACKING_ERROR_CODE.ALREADY_TRACKING]: 'You are already tracking a task.',
    [TRACKING_ERROR_CODE.NOT_TRACKING]: 'There is no session to change.',
    [TRACKING_ERROR_CODE.NOT_RUNNING]: 'The timer is already paused.',
    [TRACKING_ERROR_CODE.NOT_PAUSED]: 'The timer is already running.',
    [TRACKING_ERROR_CODE.SESSION_EXPIRED]: 'Your session has expired.'
};

const SCREENSHOT_WARNING_MESSAGE = 'Screenshots have stopped working. Tracking continues normally.';
const NO_INTERNET_MESSAGE = 'No internet connection — buffering.';
const SERVER_UNREACHABLE_MESSAGE = "Can't reach the server — buffering.";

function syncStatusMessage(syncStatus) {
    if (!syncStatus) {
        return null;
    }

    if (!syncStatus.online) {
        return NO_INTERNET_MESSAGE;
    }

    if (syncStatus.syncStuck) {
        return SERVER_UNREACHABLE_MESSAGE;
    }

    return null;
}

function trackingMessage(tracking) {
    if (tracking?.syncState === TRACKING_SYNC_STATE.REJECTED) {
        return 'The server refused this session. It will not be saved.';
    }

    if (tracking?.syncState === TRACKING_SYNC_STATE.FAILED) {
        return 'Not saved to the server yet.';
    }

    return null;
}

function panelMessage(error, tracking, screenshotWarning) {
    if (error) {
        return ERROR_MESSAGES[error] ?? 'We could not update the timer.';
    }

    return trackingMessage(tracking) ?? (screenshotWarning ? SCREENSHOT_WARNING_MESSAGE : null);
}

function panelStatus(tracking) {
    if (tracking?.status === TRACKING_STATUS.RUNNING) {
        return TIMER_STATUS.RUNNING;
    }

    if (tracking?.status === TRACKING_STATUS.PAUSED) {
        return TIMER_STATUS.PAUSED;
    }

    return TIMER_STATUS.IDLE;
}

function panelSubtitle(tracking, inTodaysPlan) {
    if (!tracking) {
        return 'Pick a task on the left to start the timer';
    }

    return inTodaysPlan
        ? `${tracking.task.projectName} · In today’s plan`
        : tracking.task.projectName;
}

export default function TimerPanel() {
    const { tracking: trackingSlice, taskSelection, taskList, todayPlan } = useTimerWorkspace();
    const { tracking, elapsedMs, error, pause, resume } = trackingSlice;
    const { selectedTask, trackedTaskId } = taskSelection;
    const screenshotWarning = useScreenshotWarning();
    const syncStatus = useSyncStatus();

    const panelTaskId = trackedTaskId ?? selectedTask?.id ?? null;
    const panelTask = taskList.tasks.find((task) => task.id === panelTaskId) ?? null;
    const requestedBy = panelTask?.requestedBy ?? null;

    const status = panelStatus(tracking);
    const displayMs = tracking ? tracking.dailyBaselineMs + elapsedMs : elapsedMs;
    const title = tracking ? tracking.task.title : 'No task selected';
    const subtitle = panelSubtitle(
        tracking,
        trackedTaskId !== null && todayPlan.isPinned(trackedTaskId)
    );

    const message = panelMessage(error, tracking, screenshotWarning);
    const syncMessage = syncStatusMessage(syncStatus);

    return (
        <section
            aria-label="Timer"
            data-running={status === TIMER_STATUS.RUNNING ? 'true' : undefined}
            className={cn(
                'relative flex flex-col items-center gap-5 overflow-hidden rounded-2xl border border-line-strong bg-card px-8 py-8 text-center',
                status === TIMER_STATUS.RUNNING && 'bg-hero-live'
            )}
        >
            {status === TIMER_STATUS.RUNNING && (
                <span
                    aria-hidden="true"
                    className="bg-hero-live-line absolute inset-x-0 top-0 h-[3px]"
                />
            )}

            <TimeboxButton task={panelTask} />

            <div className="flex w-full min-w-0 flex-col items-center gap-3">
                <TimerStatusBadge status={status} />

                <div className="w-full min-w-0">
                    <h2
                        title={title}
                        className="truncate text-[22px] leading-tight font-extrabold tracking-[-0.01em] text-ink"
                    >
                        {title}
                    </h2>
                    <p title={subtitle} className="mt-1 truncate text-sm text-ink-muted">
                        {subtitle}
                    </p>
                </div>
            </div>

            <TimerDisplay ms={displayMs} />

            <TimerControl status={status} onPause={pause} onResume={resume} />

            {requestedBy && (
                <div className="flex items-center gap-2">
                    <UserAvatar user={requestedBy} size="sm" />
                    <p className="text-sm text-ink-muted">
                        Requested by{' '}
                        <span className="font-semibold text-ink">{requestedBy.name}</span>
                    </p>
                </div>
            )}

            {(message || syncMessage) && (
                <div className="flex flex-col items-center gap-1">
                    {message && <p className="text-sm text-danger-ink">{message}</p>}
                    {syncMessage && (
                        <p className="text-xs font-semibold text-ink-muted" role="status">
                            {syncMessage}
                        </p>
                    )}
                </div>
            )}
        </section>
    );
}
