import { afterEach, describe, expect, it } from 'vitest';
import { setActiveTimeZone } from '@/helpers/timezone';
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

    describe('under another timezone', () => {
        afterEach(() => setActiveTimeZone(null));

        it('counts days in the effective timezone', () => {
            setActiveTimeZone('Asia/Tokyo');
            const now = new Date('2026-10-13T20:00:00Z');

            expect(formatLastTimed('2026-10-13T10:00:00Z', now)).toBe('Yesterday');
            expect(formatLastTimed('2026-10-13T16:00:00Z', now)).toBe('Oct 14');
        });

        it('names the weekday in the effective timezone', () => {
            setActiveTimeZone('Asia/Tokyo');
            const now = new Date('2026-10-13T20:00:00Z');

            expect(formatLastTimed('2026-10-11T16:00:00Z', now)).toBe('Mon');
        });
    });
});
