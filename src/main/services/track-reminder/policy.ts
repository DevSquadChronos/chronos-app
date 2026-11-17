import { ACTIVITY_WINDOW_MS, STREAK_GAP_MS } from '@/main/constants/track-reminder';
import type { ReminderStreak, TrackReminderState } from '@/main/types/track-reminder';
import { localDayKey } from '@/helpers/relative-day';

export function emptyStreak(): ReminderStreak {
    return { startedAt: null, lastActiveAt: null, lastPollAt: null };
}

export function freshState(now: number): TrackReminderState {
    return { day: localDayKey(new Date(now)), armed: true };
}

export function forToday(state: TrackReminderState, now: number): TrackReminderState {
    const day = localDayKey(new Date(now));

    return state.day === day ? state : { day, armed: true };
}

export function advanceStreak(streak: ReminderStreak, idleMs: number, now: number): ReminderStreak {
    const gapSincePoll = streak.lastPollAt === null ? 0 : now - streak.lastPollAt;
    const base = gapSincePoll > STREAK_GAP_MS ? emptyStreak() : streak;

    if (idleMs < ACTIVITY_WINDOW_MS) {
        const continues =
            base.startedAt !== null &&
            base.lastActiveAt !== null &&
            now - base.lastActiveAt <= STREAK_GAP_MS;

        return {
            startedAt: continues ? base.startedAt : now,
            lastActiveAt: now,
            lastPollAt: now
        };
    }

    const broken =
        idleMs > STREAK_GAP_MS ||
        base.lastActiveAt === null ||
        now - base.lastActiveAt > STREAK_GAP_MS;

    return broken
        ? { startedAt: null, lastActiveAt: null, lastPollAt: now }
        : { ...base, lastPollAt: now };
}

export function streakComplete(streak: ReminderStreak, now: number, thresholdMs: number): boolean {
    return (
        streak.startedAt !== null &&
        streak.lastActiveAt !== null &&
        now - streak.lastActiveAt < ACTIVITY_WINDOW_MS &&
        now - streak.startedAt >= thresholdMs
    );
}

export function canRemind(state: TrackReminderState, now: number): boolean {
    return forToday(state, now).armed;
}

export function disarm(state: TrackReminderState, now: number): TrackReminderState {
    return { ...forToday(state, now), armed: false };
}

export function rearm(now: number): TrackReminderState {
    return freshState(now);
}
