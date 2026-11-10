import type { BaseError } from '@/contracts/errors';
import type { TasksError } from '@/contracts/organizations';
import type { StartTrackingInput, TrackingResult } from '@/contracts/tracking';
import type { TimelineEntry } from '@/contracts/time-entries';
import type { PeriodWindow } from '@/helpers/periods';
import type { Outcome } from './global';

export interface CliDeps {
    withSession: <T, E extends BaseError<string> = TasksError>(
        read: (token: string) => Promise<Outcome<T, E>>
    ) => Promise<Outcome<T, E | TasksError>>;
    startTrackedTask: (input: StartTrackingInput) => TrackingResult;
    switchTrackedTask: (input: StartTrackingInput) => TrackingResult;
    stopTrackedSession: () => TrackingResult;
    pauseTrackedSession: () => TrackingResult;
    resumeTrackedSession: () => TrackingResult;
    localEntriesToday: (organizationSlug: string, window?: PeriodWindow) => TimelineEntry[];
    notifyTimeDataChanged: (organizationSlug: string) => void;
    isSignedIn: () => boolean;
    sessionUserId: () => string | null;
    canTrack: () => boolean;
}
