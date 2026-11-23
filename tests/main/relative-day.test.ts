import { describe, expect, it } from 'vitest';
import type { RelativeDayTranslate } from '@/helpers/relative-day';
import {
    formatClock,
    formatEventDay,
    formatRelativeDay,
    localDayKey
} from '@/helpers/relative-day';

const t: RelativeDayTranslate = (key, params) =>
    params?.count === undefined ? key : `${key}:${params.count}`;

describe('localDayKey', () => {
    it('formats the local calendar day of a Date', () => {
        expect(localDayKey(new Date(2026, 8, 5, 23, 59))).toBe('2026-09-05');
    });

    it('accepts an ISO instant and reads it in local time', () => {
        const instant = new Date(2026, 0, 1, 0, 30).toISOString();

        expect(localDayKey(instant)).toBe('2026-01-01');
    });
});

describe('formatRelativeDay', () => {
    const now = new Date(2026, 9, 9, 14, 0);

    it('says Today for an instant earlier the same local day', () => {
        expect(formatRelativeDay(new Date(2026, 9, 9, 0, 5).toISOString(), t, now)).toBe(
            'relativeDay.today'
        );
    });

    it('says Yesterday for an instant on the previous local day, even late at night', () => {
        expect(formatRelativeDay(new Date(2026, 9, 8, 23, 59).toISOString(), t, now)).toBe(
            'relativeDay.yesterday'
        );
    });

    it('counts whole local calendar days for older instants', () => {
        expect(formatRelativeDay(new Date(2026, 9, 7, 8, 0).toISOString(), t, now)).toBe(
            'relativeDay.daysAgo:2'
        );
        expect(formatRelativeDay(new Date(2026, 9, 6, 23, 0).toISOString(), t, now)).toBe(
            'relativeDay.daysAgo:3'
        );
    });

    it('counts calendar days across a daylight-saving change', () => {
        const afterChange = new Date(2026, 10, 3, 9, 0);

        expect(formatRelativeDay(new Date(2026, 9, 31, 9, 0).toISOString(), t, afterChange)).toBe(
            'relativeDay.daysAgo:3'
        );
    });

    it('clamps an instant in the future to Today', () => {
        expect(formatRelativeDay(new Date(2026, 9, 10, 9, 0).toISOString(), t, now)).toBe(
            'relativeDay.today'
        );
    });
});

describe('formatClock', () => {
    it('formats local 24-hour time without a leading zero on the hour', () => {
        expect(formatClock(new Date(2026, 10, 6, 9, 5).toISOString())).toBe('9:05');
        expect(formatClock(new Date(2026, 10, 6, 15, 30).toISOString())).toBe('15:30');
        expect(formatClock(new Date(2026, 10, 6, 0, 0).toISOString())).toBe('0:00');
    });
});

describe('formatEventDay', () => {
    const now = new Date(2026, 10, 6, 14, 0);

    it('says Today for an event starting later today', () => {
        expect(formatEventDay(new Date(2026, 10, 6, 15, 30).toISOString(), t, now)).toBe(
            'relativeDay.today'
        );
    });

    it('says Tomorrow for an event starting tomorrow', () => {
        expect(formatEventDay(new Date(2026, 10, 7, 0, 30).toISOString(), t, now)).toBe(
            'relativeDay.tomorrow'
        );
    });

    it('says Today for an event that started before today and is still running', () => {
        expect(formatEventDay(new Date(2026, 10, 5, 23, 0).toISOString(), t, now)).toBe(
            'relativeDay.today'
        );
    });
});
