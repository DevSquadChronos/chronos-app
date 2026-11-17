import {
    ACTIVE_STREAK_MS,
    ACTIVITY_WINDOW_MS,
    COOLDOWN_AFTER_SHOWN_MS,
    DISMISS_MS,
    MAX_PER_DAY,
    SNOOZE_MS,
    STREAK_GAP_MS
} from '@/main/constants/track-reminder';
import type { ReminderStreak, TrackReminderState } from '@/main/types/track-reminder';
import { localDayKey } from '@/helpers/relative-day';

export function emptyStreak(): ReminderStreak {
    return { startedAt: null, lastActiveAt: null, lastPollAt: null };
}

export function freshState(now: number): TrackReminderState {
    return { day: localDayKey(new Date(now)), shownToday: 0, suppressedUntil: 0 };
}

export function forToday(state: TrackReminderState, now: number): TrackReminderState {
    const day = localDayKey(new Date(now));

    return state.day === day ? state : { ...state, day, shownToday: 0 };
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

export function streakComplete(streak: ReminderStreak, now: number): boolean {
    return (
        streak.startedAt !== null &&
        streak.lastActiveAt !== null &&
        now - streak.lastActiveAt < ACTIVITY_WINDOW_MS &&
        now - streak.startedAt >= ACTIVE_STREAK_MS
    );
}

export function canRemind(state: TrackReminderState, now: number): boolean {
    const current = forToday(state, now);
    const until = current.suppressedUntil - now > DISMISS_MS ? now : current.suppressedUntil;

    return current.shownToday < MAX_PER_DAY && now >= until;
}

export function recordShown(state: TrackReminderState, now: number): TrackReminderState {
    const current = forToday(state, now);

    return {
        ...current,
        shownToday: current.shownToday + 1,
        suppressedUntil: Math.max(current.suppressedUntil, now + COOLDOWN_AFTER_SHOWN_MS)
    };
}

export function snooze(state: TrackReminderState, now: number): TrackReminderState {
    return { ...forToday(state, now), suppressedUntil: now + SNOOZE_MS };
}

export function dismiss(state: TrackReminderState, now: number): TrackReminderState {
    return { ...forToday(state, now), suppressedUntil: now + DISMISS_MS };
}
