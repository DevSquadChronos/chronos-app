import { Pause, Play, Square } from 'lucide-react';
import { cn, formatElapsed } from '@/lib/utils';

const ERROR_MESSAGES = {
    already_tracking: 'You are already tracking a task.',
    not_tracking: 'There is no session to change.',
    not_running: 'The timer is already paused.',
    not_paused: 'The timer is already running.',
    session_expired: 'Your session has expired.'
};

const CONTROL_CLASSES =
    'flex size-11 shrink-0 items-center justify-center rounded-full shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50';

function ControlButton({ label, onClick, disabled = false, variant = 'primary', children }) {
    return (
        <button
            type="button"
            aria-label={label}
            disabled={disabled}
            aria-disabled={disabled}
            onClick={onClick}
            className={cn(
                CONTROL_CLASSES,
                variant === 'primary' &&
                    'bg-primary text-primary-foreground hover:bg-primary/90 disabled:hover:bg-primary',
                variant === 'secondary' &&
                    'bg-secondary text-secondary-foreground hover:bg-secondary/80'
            )}
        >
            {children}
        </button>
    );
}

export default function TopBar({
    selectedTask = null,
    tracking = null,
    elapsedMs = 0,
    error = null,
    onStart,
    onPause,
    onResume,
    onStop
}) {
    const title = tracking ? tracking.task.title : (selectedTask?.title ?? 'Not tracking');
    const subtitle = tracking
        ? tracking.task.projectName
        : (selectedTask?.project.name ?? 'Pick a task below to start the timer');

    const message = error
        ? (ERROR_MESSAGES[error] ?? 'We could not update the timer.')
        : tracking?.syncState === 'failed'
          ? 'Not saved to the server yet.'
          : null;

    return (
        <header className="flex items-center justify-between gap-4 border-b border-border px-6 py-4">
            <div className="min-w-0">
                <h1 className="truncate text-xl font-semibold tracking-tight">{title}</h1>
                <p className="truncate text-sm text-muted-foreground">{subtitle}</p>
                {message && <p className="truncate text-sm text-destructive">{message}</p>}
            </div>

            <div className="flex shrink-0 items-center gap-4">
                <span className="font-mono text-2xl font-semibold tabular-nums sm:text-3xl">
                    {formatElapsed(elapsedMs)}
                </span>

                <div className="flex shrink-0 items-center gap-2">
                    {!tracking && (
                        <ControlButton
                            label="Start timer"
                            disabled={!selectedTask}
                            onClick={onStart}
                        >
                            <Play className="size-5 fill-current" />
                        </ControlButton>
                    )}

                    {tracking?.status === 'running' && (
                        <ControlButton label="Pause timer" onClick={onPause}>
                            <Pause className="size-5 fill-current" />
                        </ControlButton>
                    )}

                    {tracking?.status === 'paused' && (
                        <ControlButton label="Resume timer" onClick={onResume}>
                            <Play className="size-5 fill-current" />
                        </ControlButton>
                    )}

                    {tracking && (
                        <ControlButton label="Stop timer" variant="secondary" onClick={onStop}>
                            <Square className="size-4 fill-current" />
                        </ControlButton>
                    )}
                </div>
            </div>
        </header>
    );
}
