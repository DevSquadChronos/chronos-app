import { describe, expect, it } from 'vitest';
import { formatTaskTime } from '@/renderer/lib/utils';

describe('formatTaskTime (DTT-280)', () => {
    it.each([
        ['nothing tracked', 0, ''],
        ['an invalid value', Number.NaN, ''],
        ['under a minute', 40_000, '<1m'],
        ['whole minutes', 600_000, '10m'],
        ['hours and minutes', 6_360_000, '1h 46m']
    ])('formats %s while idle', (_label, ms, expected) => {
        expect(formatTaskTime(ms, false)).toBe(expected);
    });

    it('defaults to the idle format', () => {
        expect(formatTaskTime(600_000)).toBe('10m');
    });

    it('formats a running task as a ticking clock', () => {
        expect(formatTaskTime(40_000, true)).toBe('00:40');
        expect(formatTaskTime(3_900_000, true)).toBe('1h05');
    });
});
