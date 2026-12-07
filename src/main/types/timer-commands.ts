import type { BaseError } from '@/contracts/errors';
import type { TasksError } from '@/contracts/organizations';
import type { StartTrackingInput, TrackingResult } from '@/contracts/tracking';
import type { Outcome } from './global';

export type TimerCommandAction = 'start' | 'pause';

export type TimerCommandOutcome =
    | 'started'
    | 'already_running'
    | 'paused'
    | 'already_paused'
    | 'unknown_task'
    | 'other_organization'
    | 'screen_recording_required'
    | 'idle_prompt_open'
    | 'failed';

export type TimerCommandClaim =
    { kind: 'claimed'; command: TimerCommand | null } | { kind: 'taken' };

export interface TimerCommand {
    id: number;
    action: TimerCommandAction;
    taskId: number | null;
    organizationSlug: string;
    expiresAt: number;
}

export interface TimerCommandDeps {
    withSession: <T, E extends BaseError<string> = TasksError>(
        read: (token: string) => Promise<Outcome<T, E>>
    ) => Promise<Outcome<T, E | TasksError>>;
    startTrackedTask: (input: StartTrackingInput) => TrackingResult;
    switchTrackedTask: (input: StartTrackingInput) => TrackingResult;
    pauseTrackedSession: () => TrackingResult;
    resumeTrackedSession: () => TrackingResult;
    canTrack: () => boolean;
}
