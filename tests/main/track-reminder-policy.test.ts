import { describe, expect, it } from 'vitest';
import {
    ACTIVE_STREAK_MS,
    COOLDOWN_AFTER_SHOWN_MS,
    DISMISS_MS,
    MAX_PER_DAY,
    POLL_MS,
    SNOOZE_MS
} from '@/main/constants/track-reminder';
import {
    advanceStreak,
    canRemind,
    dismiss,
    emptyStreak,
    forToday,
    freshState,
    recordShown,
    snooze,
    streakComplete
} from '@/main/services/track-reminder/policy';
import type { ReminderStreak } from '@/main/types/track-reminder';

const T0 = new Date(2026, 5, 10, 10, 0, 0).getTime();

function run(
    start: ReminderStreak,
    from: number,
    steps: number,
    idleMs: number
): { streak: ReminderStreak; now: number } {
    let streak = start;
    let now = from;

    for (let i = 0; i < steps; i += 1) {
        now += POLL_MS;
        streak = advanceStreak(streak, idleMs, now);
    }

    return { streak, now };
}

describe('advanceStreak / streakComplete', () => {
    it('builds to 120 s of sustained activity at 5 s polls', () => {
        const almost = run(emptyStreak(), T0, 23, 1_000);
        expect(streakComplete(almost.streak, almost.now)).toBe(false);

        const done = run(almost.streak, almost.now, 2, 1_000);
        expect(streakComplete(done.streak, done.now)).toBe(true);
    });

    it('resets on an idle reading above the gap', () => {
        const active = run(emptyStreak(), T0, 10, 1_000);
        const idle = run(active.streak, active.now, 1, 61_000);

        expect(idle.streak.startedAt).toBeNull();
        expect(idle.streak.lastActiveAt).toBeNull();
    });

    it('resets when polling stalled longer than the gap', () => {
        const active = run(emptyStreak(), T0, 20, 1_000);
        const later = active.now + 90_000;
        const streak = advanceStreak(active.streak, 1_000, later);

        expect(streak.startedAt).toBe(later);
    });

    it('keeps the streak through a pause shorter than the gap', () => {
        const active = run(emptyStreak(), T0, 12, 1_000);
        const startedAt = active.streak.startedAt;
        const paused = run(active.streak, active.now, 4, 40_000);
        const back = run(paused.streak, paused.now, 1, 1_000);

        expect(back.streak.startedAt).toBe(startedAt);
    });

    it('starts over when activity resumes after a pause longer than the gap', () => {
        const active = run(emptyStreak(), T0, 12, 1_000);
        const paused = run(active.streak, active.now, 13, 40_000);
        const back = run(paused.streak, paused.now, 1, 1_000);

        expect(back.streak.startedAt).toBe(back.now);
    });

    it('is not complete when the last activity is stale', () => {
        const active = run(emptyStreak(), T0, 30, 1_000);
        const idle = run(active.streak, active.now, 7, 40_000);

        expect(idle.now - ACTIVE_STREAK_MS).toBeGreaterThan(active.streak.startedAt as number);
        expect(streakComplete(idle.streak, idle.now)).toBe(false);
    });

    it('is not complete for an empty streak', () => {
        expect(streakComplete(emptyStreak(), T0)).toBe(false);
    });
});

describe('backoff', () => {
    it('allows a fresh state', () => {
        expect(canRemind(freshState(T0), T0)).toBe(true);
    });

    it('blocks for 60 minutes after a reminder was shown', () => {
        const state = recordShown(freshState(T0), T0);

        expect(canRemind(state, T0 + COOLDOWN_AFTER_SHOWN_MS - 1)).toBe(false);
        expect(canRemind(state, T0 + COOLDOWN_AFTER_SHOWN_MS)).toBe(true);
    });

    it('snooze replaces the cooldown with 30 minutes', () => {
        const shown = recordShown(freshState(T0), T0);
        const state = snooze(shown, T0 + 1_000);

        expect(canRemind(state, T0 + 1_000 + SNOOZE_MS - 1)).toBe(false);
        expect(canRemind(state, T0 + 1_000 + SNOOZE_MS)).toBe(true);
    });

    it('dismiss blocks for 2 hours', () => {
        const state = dismiss(freshState(T0), T0);

        expect(canRemind(state, T0 + DISMISS_MS - 1)).toBe(false);
        expect(canRemind(state, T0 + DISMISS_MS)).toBe(true);
    });

    it('caps reminders per local day', () => {
        let state = freshState(T0);
        let now = T0;

        for (let i = 0; i < MAX_PER_DAY; i += 1) {
            expect(canRemind(state, now)).toBe(true);
            state = recordShown(state, now);
            now += COOLDOWN_AFTER_SHOWN_MS;
        }

        expect(canRemind(state, now)).toBe(false);
        expect(state.shownToday).toBe(MAX_PER_DAY);
    });

    it('resets the count at local midnight', () => {
        const evening = new Date(2026, 5, 10, 23, 30, 0).getTime();
        const morning = new Date(2026, 5, 11, 0, 5, 0).getTime();
        let state = freshState(evening);

        for (let i = 0; i < MAX_PER_DAY; i += 1) state = recordShown(state, evening);
        state = { ...state, suppressedUntil: 0 };

        expect(canRemind(state, evening)).toBe(false);
        expect(canRemind(state, morning)).toBe(true);
        expect(forToday(state, morning)).toMatchObject({ day: '2026-06-11', shownToday: 0 });
    });

    it('does not block longer than a dismiss when the clock moved back', () => {
        const state = dismiss(freshState(T0), T0 + 10 * DISMISS_MS);

        expect(canRemind(state, T0)).toBe(true);
    });
});
