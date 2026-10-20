import { describe, expect, it } from 'vitest';
import { formatLastTimed } from '@/renderer/lib/utils';

const NOW = new Date(2026, 9, 13, 9, 30);
const at = (...parts) => new Date(...parts).toISOString();

describe('formatLastTimed (DTT-181)', () => {
    it.each([
        ['just before midnight yesterday', at(2026, 9, 12, 23, 59), 'Yesterday'],
        ['at the start of yesterday', at(2026, 9, 12, 0, 0), 'Yesterday'],
        ['two days ago', at(2026, 9, 11, 0, 0), 'Sun'],
        ['six days ago', at(2026, 9, 7, 18, 0), 'Wed'],
        ['seven days ago', at(2026, 9, 6, 18, 0), 'Oct 6'],
        ['in another month', at(2026, 8, 20, 12, 0), 'Sep 20']
    ])('formats %s', (_label, iso, expected) => {
        expect(formatLastTimed(iso, NOW)).toBe(expected);
    });

    it('defaults to the current time', () => {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);

        expect(formatLastTimed(yesterday.toISOString())).toBe('Yesterday');
    });
});
