import TimerStatusBadge from '@/components/timer/TimerStatusBadge';
import TimerDisplay from '@/components/timer/TimerDisplay';
import TimerControl from '@/components/timer/TimerControl';
import UserAvatar from '@/components/user-avatar';
import { TIMER_STATUS } from '@/lib/status';
import {
    TRACKING_ERROR_CODE,
    TRACKING_STATUS,
    TRACKING_SYNC_STATE
} from '../../../contracts/tracking';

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
    if (!syncStatus?.offline) return null;

    return syncStatus.online ? SERVER_UNREACHABLE_MESSAGE : NO_INTERNET_MESSAGE;
}

function trackingMessage(tracking) {
    if (tracking?.syncState === TRACKING_SYNC_STATE.REJECTED) {
        return 'The server refused this session. It will not be saved.';
    }

    if (tracking?.syncState === TRACKING_SYNC_STATE.FAILED) return 'Not saved to the server yet.';

    return null;
}

function panelMessage(error, tracking, screenshotWarning) {
    if (error) return ERROR_MESSAGES[error] ?? 'We could not update the timer.';

    return trackingMessage(tracking) ?? (screenshotWarning ? SCREENSHOT_WARNING_MESSAGE : null);
}

function panelStatus(tracking, selectedTask) {
    if (tracking?.status === TRACKING_STATUS.RUNNING) return TIMER_STATUS.RUNNING;
    if (tracking?.status === TRACKING_STATUS.PAUSED) return TIMER_STATUS.PAUSED;

    return selectedTask ? TIMER_STATUS.READY : TIMER_STATUS.IDLE;
}

export default function TimerPanel({
    selectedTask = null,
    tracking = null,
    elapsedMs = 0,
    error = null,
    requestedBy = null,
    screenshotWarning = null,
    syncStatus = null,
    onStart,
    onPause,
    onResume
}) {
    const status = panelStatus(tracking, selectedTask);
    const title = tracking ? tracking.task.title : (selectedTask?.title ?? 'No task selected');
    const subtitle = tracking
        ? tracking.task.projectName
        : (selectedTask?.project.name ?? 'Pick a task to start the timer');

    const message = panelMessage(error, tracking, screenshotWarning);
    const syncMessage = syncStatusMessage(syncStatus);

    return (
        <section
            aria-label="Timer"
            className="flex flex-col items-center gap-6 rounded-xl border border-border bg-card px-8 py-8 text-center shadow-sm"
        >
            <div className="flex w-full min-w-0 flex-col items-center gap-3">
                <TimerStatusBadge status={status} />

                <div className="w-full min-w-0">
                    <h1 className="truncate text-lg font-semibold">{title}</h1>
                    <p className="truncate text-base text-muted-foreground">{subtitle}</p>
                </div>
            </div>

            <TimerDisplay ms={elapsedMs} />

            <TimerControl status={status} onStart={onStart} onPause={onPause} onResume={onResume} />

            {requestedBy && (
                <div className="flex items-center gap-2">
                    <UserAvatar user={requestedBy} size="sm" />
                    <p className="text-sm text-muted-foreground">
                        Requested by{' '}
                        <span className="font-medium text-foreground">{requestedBy.name}</span>
                    </p>
                </div>
            )}

            {(message || syncMessage) && (
                <div className="flex flex-col items-center gap-1">
                    {message && <p className="text-sm text-destructive">{message}</p>}
                    {syncMessage && (
                        <p className="text-xs font-medium text-muted-foreground" role="status">
                            {syncMessage}
                        </p>
                    )}
                </div>
            )}
        </section>
    );
}
