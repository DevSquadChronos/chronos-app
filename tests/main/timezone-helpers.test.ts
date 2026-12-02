import { afterEach, describe, expect, it } from 'vitest';
import { isCalendarDate, localClock, localDate, localDayWindow } from '@/helpers/calendar';
import { buildCalendarWindow, buildPeriodWindows, startOfDay } from '@/helpers/periods';
import {
    formatClock,
    formatEventDay,
    formatRelativeDay,
    localDayKey
} from '@/helpers/relative-day';
import {
    activeTimeZone,
    addZonedDays,
    isValidTimeZone,
    msUntilNextZonedDay,
    setActiveTimeZone,
    systemTimeZone,
    zonedDayStart,
    zonedParts
} from '@/helpers/timezone';

const SAO_PAULO = 'America/Sao_Paulo';
const NEW_YORK = 'America/New_York';
const TOKYO = 'Asia/Tokyo';

afterEach(() => setActiveTimeZone(null));

describe('active timezone', () => {
    it('falls back to the computer timezone', () => {
        expect(activeTimeZone()).toBe(systemTimeZone());
    });

    it('uses the timezone it is given', () => {
        setActiveTimeZone(TOKYO);

        expect(activeTimeZone()).toBe(TOKYO);
    });

    it.each([['Mars/Olympus'], [''], [null]])('ignores %s', (value) => {
        setActiveTimeZone(value);

        expect(activeTimeZone()).toBe(systemTimeZone());
    });

    it('accepts a legacy alias the platform knows', () => {
        expect(isValidTimeZone('Asia/Calcutta')).toBe(true);
        expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    });
});

describe('zonedParts', () => {
    it('reads the wall clock of the timezone', () => {
        const parts = zonedParts(Date.parse('2026-06-15T02:30:00Z'), TOKYO);

        expect(parts).toMatchObject({ year: 2026, month: 5, day: 15, hour: 11, minute: 30 });
    });

    it('moves to the previous day behind UTC', () => {
        const parts = zonedParts(Date.parse('2026-06-15T02:30:00Z'), SAO_PAULO);

        expect(parts).toMatchObject({ year: 2026, month: 5, day: 14, hour: 23, minute: 30 });
    });

    it('reports midnight as hour 0', () => {
        expect(zonedParts(Date.parse('2026-01-01T05:00:00Z'), NEW_YORK).hour).toBe(0);
    });
});

describe('zonedDayStart', () => {
    it('finds local midnight in a fixed-offset zone', () => {
        expect(new Date(zonedDayStart(2026, 5, 15, TOKYO)).toISOString()).toBe(
            '2026-06-14T15:00:00.000Z'
        );
    });

    it('is 23 hours long on the spring-forward day', () => {
        const start = zonedDayStart(2026, 2, 8, NEW_YORK);
        const next = zonedDayStart(2026, 2, 9, NEW_YORK);

        expect((next - start) / 3_600_000).toBe(23);
    });

    it('is 25 hours long on the fall-back day', () => {
        const start = zonedDayStart(2026, 10, 1, NEW_YORK);
        const next = zonedDayStart(2026, 10, 2, NEW_YORK);

        expect((next - start) / 3_600_000).toBe(25);
    });

    it('starts at the first instant when midnight does not exist', () => {
        const start = zonedDayStart(2018, 10, 4, SAO_PAULO);
        const parts = zonedParts(start, SAO_PAULO);

        expect(parts).toMatchObject({ year: 2018, month: 10, day: 4 });
        expect(zonedParts(start - 1, SAO_PAULO).day).toBe(3);
    });

    it('rolls over months and years', () => {
        expect(zonedDayStart(2026, 0, 0, TOKYO)).toBe(zonedDayStart(2025, 11, 31, TOKYO));
        expect(zonedDayStart(2026, 12, 1, TOKYO)).toBe(zonedDayStart(2027, 0, 1, TOKYO));
    });
});

describe('startOfDay under another timezone', () => {
    it('uses the active timezone day, not the computer day', () => {
        setActiveTimeZone(TOKYO);

        expect(startOfDay(new Date('2026-06-15T20:00:00Z')).toISOString()).toBe(
            '2026-06-15T15:00:00.000Z'
        );
        expect(startOfDay(new Date('2026-06-15T10:00:00Z')).toISOString()).toBe(
            '2026-06-14T15:00:00.000Z'
        );
    });

    it('does not move when the timezone is the computer one', () => {
        setActiveTimeZone(systemTimeZone());
        const now = new Date(2026, 8, 22, 14, 37);

        expect(startOfDay(now).getTime()).toBe(new Date(2026, 8, 22).getTime());
    });
});

describe('addZonedDays', () => {
    it('keeps local midnight across a DST change', () => {
        setActiveTimeZone(NEW_YORK);
        const saturday = new Date(zonedDayStart(2026, 2, 7, NEW_YORK));
        const monday = addZonedDays(saturday, 2);

        expect(monday.getTime()).toBe(zonedDayStart(2026, 2, 9, NEW_YORK));
    });
});

describe('buildPeriodWindows under another timezone', () => {
    it('covers the effective day when it differs from the computer day', () => {
        setActiveTimeZone(TOKYO);
        const windows = buildPeriodWindows(new Date('2026-06-15T20:00:00Z'));

        expect(windows.today).toEqual({
            from: '2026-06-15T15:00:00.000Z',
            to: '2026-06-16T15:00:00.000Z'
        });
    });

    it('starts the week on Monday of the effective timezone', () => {
        setActiveTimeZone(TOKYO);
        const windows = buildPeriodWindows(new Date('2026-06-14T16:00:00Z'));

        expect(windows.week.from).toBe('2026-06-14T15:00:00.000Z');
        expect(windows.week.to).toBe('2026-06-21T15:00:00.000Z');
        expect(windows.previous_week.from).toBe('2026-06-07T15:00:00.000Z');
    });

    it('starts months on the first of the effective timezone', () => {
        setActiveTimeZone(TOKYO);
        const windows = buildPeriodWindows(new Date('2026-06-30T16:00:00Z'));

        expect(windows.month.from).toBe('2026-06-30T15:00:00.000Z');
        expect(windows.month.to).toBe('2026-07-31T15:00:00.000Z');
        expect(windows.previous_month.from).toBe('2026-05-31T15:00:00.000Z');
    });

    it('measures the spring-forward day as 23 hours', () => {
        setActiveTimeZone(NEW_YORK);
        const { from, to } = buildPeriodWindows(new Date('2026-03-08T18:00:00Z')).today;

        expect((Date.parse(to) - Date.parse(from)) / 3_600_000).toBe(23);
    });

    it('measures the fall-back day as 25 hours', () => {
        setActiveTimeZone(NEW_YORK);
        const { from, to } = buildPeriodWindows(new Date('2026-11-01T18:00:00Z')).today;

        expect((Date.parse(to) - Date.parse(from)) / 3_600_000).toBe(25);
    });

    it('builds the calendar window for the effective today and tomorrow', () => {
        setActiveTimeZone(TOKYO);

        expect(buildCalendarWindow(new Date('2026-06-15T20:00:00Z'))).toEqual({
            from: '2026-06-15T15:00:00.000Z',
            to: '2026-06-17T15:00:00.000Z'
        });
    });
});

describe('msUntilNextZonedDay', () => {
    it('counts to the next midnight of the active timezone', () => {
        setActiveTimeZone(TOKYO);

        expect(msUntilNextZonedDay(Date.parse('2026-06-15T14:00:00Z'))).toBe(3_600_000);
    });

    it('counts a 25 hour day correctly', () => {
        setActiveTimeZone(NEW_YORK);

        expect(msUntilNextZonedDay(Date.parse('2026-11-01T04:30:00Z'))).toBe(
            25 * 3_600_000 - 30 * 60_000
        );
    });
});

const t = (key: string, params?: { count?: number }) =>
    key.replace('{{count}}', String(params?.count ?? ''));

describe('day labels under another timezone', () => {
    it('keys the day by the active timezone', () => {
        setActiveTimeZone(TOKYO);

        expect(localDayKey('2026-06-15T20:00:00Z')).toBe('2026-06-16');
        expect(localDayKey(new Date('2026-06-15T10:00:00Z'))).toBe('2026-06-15');
    });

    it('labels relative days from the active timezone', () => {
        setActiveTimeZone(TOKYO);
        const now = new Date('2026-06-15T20:00:00Z');

        expect(formatRelativeDay('2026-06-15T18:00:00Z', t, now)).toBe('Today');
        expect(formatRelativeDay('2026-06-15T10:00:00Z', t, now)).toBe('Yesterday');
        expect(formatRelativeDay('2026-06-12T10:00:00Z', t, now)).toBe('4 days ago');
    });

    it('labels days across a DST change by calendar days', () => {
        setActiveTimeZone(NEW_YORK);
        const now = new Date('2026-03-09T16:00:00Z');

        expect(formatRelativeDay('2026-03-08T16:00:00Z', t, now)).toBe('Yesterday');
        expect(formatRelativeDay('2026-03-07T16:00:00Z', t, now)).toBe('2 days ago');
    });

    it('formats clocks in the active timezone', () => {
        setActiveTimeZone(TOKYO);

        expect(formatClock('2026-06-15T02:05:00Z')).toBe('11:05');
        expect(localClock('2026-06-15T02:05:00Z')).toBe('11:05');
    });

    it('tells today from tomorrow events in the active timezone', () => {
        setActiveTimeZone(TOKYO);
        const now = new Date('2026-06-15T10:00:00Z');

        expect(formatEventDay('2026-06-15T14:00:00Z', t, now)).toBe('Today');
        expect(formatEventDay('2026-06-15T15:30:00Z', t, now)).toBe('Tomorrow');
    });

    it('formats the local date of an instant in the active timezone', () => {
        setActiveTimeZone(TOKYO);

        expect(localDate(new Date('2026-06-15T20:00:00Z'))).toBe('2026-06-16');
    });

    it('builds the day window of a date in the active timezone', () => {
        setActiveTimeZone(TOKYO);

        expect(localDayWindow('2026-06-16')).toEqual({
            from: '2026-06-15T15:00:00.000Z',
            to: '2026-06-16T15:00:00.000Z'
        });
    });

    it('validates calendar dates regardless of timezone', () => {
        setActiveTimeZone(TOKYO);

        expect(isCalendarDate('2026-02-28')).toBe(true);
        expect(isCalendarDate('2026-02-30')).toBe(false);
    });
});
