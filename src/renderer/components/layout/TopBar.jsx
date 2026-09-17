import { Pause, Play } from 'lucide-react';
import { cn, formatElapsed } from '@/lib/utils';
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

const CONTROL_CLASSES =
    'flex size-11 shrink-0 items-center justify-center rounded-full shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50';

function ControlButton({ label, onClick, disabled = false, children }) {
    return (
        <button
            type="button"
            aria-label={label}
            disabled={disabled}
            aria-disabled={disabled}
            onClick={onClick}
            className={cn(
                CONTROL_CLASSES,
                'bg-primary text-primary-foreground hover:bg-primary/90 disabled:hover:bg-primary'
            )}
        >
            {children}
        </button>
    );
}

function TrackingControls({ tracking, selectedTask, onStart, onPause, onResume }) {
    if (tracking?.status === TRACKING_STATUS.RUNNING) {
        return (
            <ControlButton label="Pause timer" onClick={onPause}>
                <Pause className="size-5 fill-current" />
            </ControlButton>
        );
    }

    if (tracking?.status === TRACKING_STATUS.PAUSED) {
        return (
            <ControlButton label="Resume timer" onClick={onResume}>
                <Play className="size-5 fill-current" />
            </ControlButton>
        );
    }

    return (
        <ControlButton label="Start timer" disabled={!selectedTask} onClick={onStart}>
            <Play className="size-5 fill-current" />
        </ControlButton>
    );
}

export default function TopBar({
    selectedTask = null,
    tracking = null,
    elapsedMs = 0,
    error = null,
    screenshotWarning = null,
    syncStatus = null,
    onStart,
    onPause,
    onResume
}) {
    const title = tracking ? tracking.task.title : (selectedTask?.title ?? 'Not tracking');
    const subtitle = tracking
        ? tracking.task.projectName
        : (selectedTask?.project.name ?? 'Pick a task below to start the timer');

    const message = error
        ? (ERROR_MESSAGES[error] ?? 'We could not update the timer.')
        : tracking?.syncState === TRACKING_SYNC_STATE.REJECTED
          ? 'The server refused this session. It will not be saved.'
          : tracking?.syncState === TRACKING_SYNC_STATE.FAILED
            ? 'Not saved to the server yet.'
            : screenshotWarning
              ? SCREENSHOT_WARNING_MESSAGE
              : null;

    const syncMessage = syncStatusMessage(syncStatus);

    return (
        <header className="flex items-center justify-between gap-4 border-b border-border px-6 py-4">
            <div className="min-w-0">
                <h1 className="truncate text-xl font-semibold tracking-tight">{title}</h1>
                <p className="truncate text-sm text-muted-foreground">{subtitle}</p>
                {message && <p className="truncate text-sm text-destructive">{message}</p>}
                {syncMessage && (
                    <p className="mt-2 text-xs font-medium text-muted-foreground" role="status">
                        {syncMessage}
                    </p>
                )}
            </div>

            <div className="flex shrink-0 items-center gap-4">
                <span className="font-mono text-2xl font-semibold tabular-nums sm:text-3xl">
                    {formatElapsed(elapsedMs)}
                </span>

                <div className="flex shrink-0 items-center gap-2">
                    <TrackingControls
                        tracking={tracking}
                        selectedTask={selectedTask}
                        onStart={onStart}
                        onPause={onPause}
                        onResume={onResume}
                    />
                </div>
            </div>
        </header>
    );
}
