import TimerStatusBadge from '@/renderer/components/timer/TimerStatusBadge';
import TimerDisplay from '@/renderer/components/timer/TimerDisplay';
import TimeboxButton from '@/renderer/components/timer/TimeboxButton';
import TimerControl from '@/renderer/components/timer/TimerControl';
import UserAvatar from '@/renderer/components/ui/user-avatar';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { useKeyboardShortcutsContext } from '@/renderer/contexts/KeyboardShortcutsProvider';
import useScreenshotWarning from '@/renderer/hooks/use-screenshot-warning';
import useSyncStatus from '@/renderer/hooks/use-sync-status';
import { TIMER_STATUS } from '@/renderer/lib/status';
import { TRACKING_ERROR_CODE, TRACKING_STATUS, TRACKING_SYNC_STATE } from '@/contracts/tracking';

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
    if (!syncStatus) return null;
    if (!syncStatus.online) return NO_INTERNET_MESSAGE;
    if (syncStatus.syncStuck) return SERVER_UNREACHABLE_MESSAGE;

    return null;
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

export default function TimerPanel() {
    const { tracking: trackingSlice, taskSelection, taskList } = useTimerWorkspace();
    const { tracking, elapsedMs, error, pause, resume } = trackingSlice;
    const { selectedTask, trackedTaskId } = taskSelection;
    const { handleStart } = useKeyboardShortcutsContext();
    const screenshotWarning = useScreenshotWarning();
    const syncStatus = useSyncStatus();

    const panelTaskId = trackedTaskId ?? selectedTask?.id ?? null;
    const panelTask = taskList.tasks.find((task) => task.id === panelTaskId) ?? null;
    const requestedBy = panelTask?.requestedBy ?? null;

    const status = panelStatus(tracking, selectedTask);
    const displayMs = tracking ? tracking.dailyBaselineMs + elapsedMs : elapsedMs;
    const title = tracking ? tracking.task.title : (selectedTask?.title ?? 'No task selected');
    const subtitle = tracking
        ? tracking.task.projectName
        : (selectedTask?.project.name ?? 'Pick a task to start the timer');

    const message = panelMessage(error, tracking, screenshotWarning);
    const syncMessage = syncStatusMessage(syncStatus);

    return (
        <section
            aria-label="Timer"
            className="relative flex flex-col items-center gap-6 rounded-xl border border-border bg-card px-8 py-8 text-center shadow-sm"
        >
            <TimeboxButton task={panelTask} />

            <div className="flex w-full min-w-0 flex-col items-center gap-3">
                <TimerStatusBadge status={status} />

                <div className="w-full min-w-0">
                    <h1 className="truncate text-lg font-semibold">{title}</h1>
                    <p className="truncate text-base text-muted-foreground">{subtitle}</p>
                </div>
            </div>

            <TimerDisplay ms={displayMs} />

            <TimerControl status={status} onStart={handleStart} onPause={pause} onResume={resume} />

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
