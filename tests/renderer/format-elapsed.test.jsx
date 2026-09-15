import { describe, expect, it } from 'vitest';
import { formatElapsed } from '@/lib/utils';

describe('formatElapsed', () => {
    it.each([
        [0, '00:00:00'],
        [999, '00:00:00'],
        [1000, '00:00:01'],
        [59_000, '00:00:59'],
        [60_000, '00:01:00'],
        [3_599_000, '00:59:59'],
        [3_600_000, '01:00:00'],
        [45_296_000, '12:34:56']
    ])('renders %ims as %s', (ms, expected) => {
        expect(formatElapsed(ms)).toBe(expected);
    });

    it('lets the hour field grow past a day instead of wrapping', () => {
        expect(formatElapsed(90_000_000)).toBe('25:00:00');
    });

    it('clamps a negative value to zero', () => {
        expect(formatElapsed(-5000)).toBe('00:00:00');
    });

    it('falls back to zero for a value that is not a finite number', () => {
        expect(formatElapsed(Number.NaN)).toBe('00:00:00');
        expect(formatElapsed(undefined)).toBe('00:00:00');
    });
});
