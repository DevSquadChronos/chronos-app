import type { TasksError, WorkspaceTask } from '@/contracts/organizations';
import type { StartTrackingInput, TrackingResult } from '@/contracts/tracking';
import type { Outcome } from '@/main/types/global';

/** Persisted cooldown state; `suppressedUntil` is epoch ms, `day` is a local `YYYY-MM-DD` key. */
export interface TrackReminderState {
    day: string;
    shownToday: number;
    suppressedUntil: number;
}

/** In-memory streak of sustained input; all fields are epoch ms or null when no streak. */
export interface ReminderStreak {
    startedAt: number | null;
    lastActiveAt: number | null;
    lastPollAt: number | null;
}

export interface TrackReminderDeps {
    onRemind: () => void;
}

export type TrackReminderStartOutcome = 'started' | 'busy' | 'fallback' | 'cancelled';

export interface TrackReminderStartDeps {
    loadTasks: (organizationSlug: string) => Promise<Outcome<WorkspaceTask[], TasksError>>;
    start: (input: StartTrackingInput, userId: string) => TrackingResult;
}
