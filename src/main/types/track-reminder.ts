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
