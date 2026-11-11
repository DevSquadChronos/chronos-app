import { describe, expect, it } from 'vitest';
import { formatDurationShort, formatElapsed, formatRunningShort } from '@/renderer/lib/utils';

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

describe('formatRunningShort', () => {
    it.each([
        [0, '00:00'],
        [47_000, '00:47'],
        [3_599_000, '59:59'],
        [3_600_000, '1h00'],
        [4_745_000, '1h19'],
        [90_000_000, '25h00']
    ])('renders %ims as %s', (ms, expected) => {
        expect(formatRunningShort(ms)).toBe(expected);
    });
});

describe('formatDurationShort', () => {
    it.each([
        [0, ''],
        [1, '<1m'],
        [999, '<1m'],
        [1000, '<1m'],
        [46_000, '<1m'],
        [59_999, '<1m'],
        [60_000, '1m'],
        [795_000, '13m'],
        [3_599_000, '59m'],
        [3_600_000, '1h 0m'],
        [8_013_000, '2h 13m'],
        [10_500_000, '2h 55m'],
        [176_400_000, '49h 0m']
    ])('renders %ims as "%s"', (ms, expected) => {
        expect(formatDurationShort(ms)).toBe(expected);
    });

    it.each([[-1000], [Number.NaN], [Number.POSITIVE_INFINITY], [undefined]])(
        'renders nothing for %s',
        (ms) => {
            expect(formatDurationShort(ms)).toBe('');
        }
    );
});
