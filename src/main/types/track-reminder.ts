/** Persisted arming state; `armed` is false after a reminder fired until a session ends or the local day changes, `day` is a local `YYYY-MM-DD` key. */
export interface TrackReminderState {
    day: string;
    armed: boolean;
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
