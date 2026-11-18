import { describe, expect, it } from 'vitest';
import {
    formatCountdown,
    formatElapsed,
    formatElapsedCompact,
    formatRunningShort,
    splitDuration
} from '@/helpers/duration';

const HOUR = 3_600_000;
const MINUTE = 60_000;

describe('splitDuration', () => {
    it('splits milliseconds into hours, minutes and seconds', () => {
        expect(splitDuration(HOUR + 2 * MINUTE + 3_000)).toEqual({
            hours: 1,
            minutes: 2,
            seconds: 3
        });
    });

    it('clamps negative, NaN and infinite values to zero', () => {
        const zero = { hours: 0, minutes: 0, seconds: 0 };

        expect(splitDuration(-5_000)).toEqual(zero);
        expect(splitDuration(Number.NaN)).toEqual(zero);
        expect(splitDuration(Number.POSITIVE_INFINITY)).toEqual(zero);
        expect(splitDuration(Number.NEGATIVE_INFINITY)).toEqual(zero);
    });

    it('floors sub-second remainders', () => {
        expect(splitDuration(999)).toEqual({ hours: 0, minutes: 0, seconds: 0 });
        expect(splitDuration(1_999)).toEqual({ hours: 0, minutes: 0, seconds: 1 });
    });

    it('keeps counting hours past one day', () => {
        expect(splitDuration(100 * HOUR + 59 * MINUTE + 59_000)).toEqual({
            hours: 100,
            minutes: 59,
            seconds: 59
        });
    });
});

describe('formatElapsed', () => {
    it('always renders hours, minutes and seconds', () => {
        expect(formatElapsed(0)).toBe('00:00:00');
        expect(formatElapsed(HOUR + 2 * MINUTE + 3_000)).toBe('01:02:03');
    });

    it('clamps invalid input to zero', () => {
        expect(formatElapsed(-1)).toBe('00:00:00');
        expect(formatElapsed(Number.NaN)).toBe('00:00:00');
    });

    it('widens the hours field past two digits without truncating', () => {
        expect(formatElapsed(120 * HOUR)).toBe('120:00:00');
    });
});

describe('formatElapsedCompact', () => {
    it('omits the hours under one hour', () => {
        expect(formatElapsedCompact(0)).toBe('00:00');
        expect(formatElapsedCompact(5 * MINUTE + 7_000)).toBe('05:07');
    });

    it('shows the hours from one hour up', () => {
        expect(formatElapsedCompact(HOUR)).toBe('1:00:00');
        expect(formatElapsedCompact(HOUR + 5 * MINUTE + 7_000)).toBe('1:05:07');
    });

    it('clamps negative and NaN input to zero', () => {
        expect(formatElapsedCompact(-90_000)).toBe('00:00');
        expect(formatElapsedCompact(Number.NaN)).toBe('00:00');
    });
});

describe('formatRunningShort', () => {
    it('shows minutes and seconds under one hour', () => {
        expect(formatRunningShort(0)).toBe('00:00');
        expect(formatRunningShort(42 * MINUTE + 9_000)).toBe('42:09');
    });

    it('shows hours and minutes from one hour up, without seconds', () => {
        expect(formatRunningShort(HOUR + 2 * MINUTE + 59_000)).toBe('1h02');
        expect(formatRunningShort(25 * HOUR + 30 * MINUTE)).toBe('25h30');
    });

    it('clamps negative and infinite input to zero', () => {
        expect(formatRunningShort(-1)).toBe('00:00');
        expect(formatRunningShort(Number.POSITIVE_INFINITY)).toBe('00:00');
    });
});

describe('formatCountdown', () => {
    it('shows whole seconds up to and including sixty', () => {
        expect(formatCountdown(0)).toBe('0');
        expect(formatCountdown(1)).toBe('1');
        expect(formatCountdown(59_000)).toBe('59');
        expect(formatCountdown(60_000)).toBe('60');
    });

    it('rounds partial seconds up', () => {
        expect(formatCountdown(1_500)).toBe('2');
        expect(formatCountdown(59_001)).toBe('60');
    });

    it('switches to the clock format above sixty seconds', () => {
        expect(formatCountdown(60_500)).toBe('01:01');
        expect(formatCountdown(10 * MINUTE)).toBe('10:00');
        expect(formatCountdown(HOUR)).toBe('1:00:00');
    });

    it('clamps negative, NaN and infinite input to zero', () => {
        expect(formatCountdown(-30_000)).toBe('0');
        expect(formatCountdown(Number.NaN)).toBe('0');
        expect(formatCountdown(Number.POSITIVE_INFINITY)).toBe('0');
    });
});
