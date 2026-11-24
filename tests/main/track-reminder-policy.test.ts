import { describe, expect, it } from 'vitest';
import { POLL_MS } from '@/main/constants/track-reminder';
import {
    advanceStreak,
    canRemind,
    emptyStreak,
    disarm,
    forToday,
    freshState,
    rearm,
    streakComplete
} from '@/main/services/track-reminder/policy';
import type { ReminderStreak } from '@/main/types/track-reminder';

const TWO_MIN = 120_000;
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
        expect(streakComplete(almost.streak, almost.now, TWO_MIN)).toBe(false);

        const done = run(almost.streak, almost.now, 2, 1_000);
        expect(streakComplete(done.streak, done.now, TWO_MIN)).toBe(true);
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

        expect(idle.now - TWO_MIN).toBeGreaterThan(active.streak.startedAt as number);
        expect(streakComplete(idle.streak, idle.now, TWO_MIN)).toBe(false);
    });

    it('honours an injected longer threshold', () => {
        const ten = 10 * 60_000;
        const at2 = run(emptyStreak(), T0, 24, 1_000);
        const at10 = run(emptyStreak(), T0, 121, 1_000);

        expect(streakComplete(at2.streak, at2.now, ten)).toBe(false);
        expect(streakComplete(at10.streak, at10.now, ten)).toBe(true);
    });

    it('is not complete for an empty streak', () => {
        expect(streakComplete(emptyStreak(), T0, TWO_MIN)).toBe(false);
    });
});

describe('armed', () => {
    it('allows a fresh state', () => {
        expect(freshState(T0)).toEqual({ day: '2026-06-10', armed: true });
        expect(canRemind(freshState(T0), T0)).toBe(true);
    });

    it('blocks after disarm, however long the same day goes on', () => {
        const state = disarm(freshState(T0), T0);

        expect(state.armed).toBe(false);
        expect(canRemind(state, T0 + 1)).toBe(false);
        expect(canRemind(state, T0 + 5 * 60 * 60_000)).toBe(false);
    });

    it('re-arms on a new local day', () => {
        const evening = new Date(2026, 5, 10, 23, 30, 0).getTime();
        const morning = new Date(2026, 5, 11, 0, 5, 0).getTime();
        const state = disarm(freshState(evening), evening);

        expect(canRemind(state, evening)).toBe(false);
        expect(canRemind(state, morning)).toBe(true);
        expect(forToday(state, morning)).toEqual({ day: '2026-06-11', armed: true });
    });

    it('rearm returns an armed state for today', () => {
        expect(rearm(T0)).toEqual({ day: '2026-06-10', armed: true });
    });
});
