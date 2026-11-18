import { describe, expect, it } from 'vitest';
import { buildCalendarWindow, buildPeriodWindows } from '@/helpers/periods';

function localParts(iso: string) {
    const date = new Date(iso);

    return {
        year: date.getFullYear(),
        month: date.getMonth(),
        day: date.getDate(),
        weekday: date.getDay(),
        hours: date.getHours(),
        minutes: date.getMinutes(),
        seconds: date.getSeconds(),
        ms: date.getMilliseconds()
    };
}

function isLocalMidnight(iso: string): boolean {
    const { hours, minutes, seconds, ms } = localParts(iso);

    return hours === 0 && minutes === 0 && seconds === 0 && ms === 0;
}

describe('buildPeriodWindows', () => {
    it('starts every window at local midnight', () => {
        const windows = buildPeriodWindows(new Date(2026, 8, 22, 14, 37, 12, 500));

        for (const window of Object.values(windows)) {
            expect(isLocalMidnight(window.from)).toBe(true);
            expect(isLocalMidnight(window.to)).toBe(true);
        }
    });

    it('covers the local day for today', () => {
        const now = new Date(2026, 8, 22, 14, 37);
        const { today } = buildPeriodWindows(now);

        expect(localParts(today.from).day).toBe(22);
        expect(localParts(today.to).day).toBe(23);
    });

    it('starts the week on Monday', () => {
        const { week, previous_week: previousWeek } = buildPeriodWindows(
            new Date(2026, 8, 22, 9, 0)
        );

        expect(localParts(week.from).weekday).toBe(1);
        expect(localParts(previousWeek.from).weekday).toBe(1);
        expect(localParts(week.from).day).toBe(21);
        expect(localParts(week.to).day).toBe(28);
    });

    it('treats Sunday as the last day of the week that started on Monday', () => {
        const { week } = buildPeriodWindows(new Date(2026, 8, 27, 23, 0));

        expect(localParts(week.from).day).toBe(21);
        expect(localParts(week.to).day).toBe(28);
    });

    it('covers the calendar month', () => {
        const { month } = buildPeriodWindows(new Date(2026, 8, 22));

        expect(localParts(month.from).day).toBe(1);
        expect(localParts(month.from).month).toBe(8);
        expect(localParts(month.to).day).toBe(1);
        expect(localParts(month.to).month).toBe(9);
    });

    it('handles the last day of a 31 day month', () => {
        const { month } = buildPeriodWindows(new Date(2026, 2, 31, 23, 59));

        expect(localParts(month.from).month).toBe(2);
        expect(localParts(month.from).day).toBe(1);
        expect(localParts(month.to).month).toBe(3);
        expect(localParts(month.to).day).toBe(1);
    });

    it('rolls the previous month back across a year boundary', () => {
        const { previous_month: previousMonth } = buildPeriodWindows(new Date(2026, 0, 5));

        expect(localParts(previousMonth.from).year).toBe(2025);
        expect(localParts(previousMonth.from).month).toBe(11);
        expect(localParts(previousMonth.from).day).toBe(1);
        expect(localParts(previousMonth.to).year).toBe(2026);
        expect(localParts(previousMonth.to).month).toBe(0);
    });

    it('leaves no gap and no overlap between a period and the one before it', () => {
        const windows = buildPeriodWindows(new Date(2026, 8, 22, 10, 0));

        expect(windows.previous_week.to).toBe(windows.week.from);
        expect(windows.previous_month.to).toBe(windows.month.from);
    });

    it('produces windows that end in the future for the current periods', () => {
        const now = new Date(2026, 8, 22, 10, 0);
        const windows = buildPeriodWindows(now);

        expect(new Date(windows.today.to).getTime()).toBeGreaterThan(now.getTime());
        expect(new Date(windows.week.to).getTime()).toBeGreaterThan(now.getTime());
        expect(new Date(windows.month.to).getTime()).toBeGreaterThan(now.getTime());
    });

    it('emits instants the backend accepts', () => {
        const windows = buildPeriodWindows(new Date(2026, 8, 22));

        for (const window of Object.values(windows)) {
            expect(window.from).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
            expect(window.to).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
        }
    });
});

describe('buildCalendarWindow', () => {
    it('covers the local today and tomorrow', () => {
        const { from, to } = buildCalendarWindow(new Date(2026, 10, 6, 14, 37));

        expect(isLocalMidnight(from)).toBe(true);
        expect(isLocalMidnight(to)).toBe(true);
        expect(localParts(from).day).toBe(6);
        expect(localParts(to).day).toBe(8);
    });

    it('rolls over a month boundary', () => {
        const { to } = buildCalendarWindow(new Date(2026, 10, 30, 9, 0));

        expect(localParts(to).month).toBe(11);
        expect(localParts(to).day).toBe(2);
    });

    it('stays within the 50 hours the backend accepts across a daylight-saving change', () => {
        for (const now of [new Date(2026, 2, 28, 12), new Date(2026, 9, 24, 12)]) {
            const { from, to } = buildCalendarWindow(now);
            const hours = (Date.parse(to) - Date.parse(from)) / 3_600_000;

            expect(hours).toBeGreaterThanOrEqual(46);
            expect(hours).toBeLessThanOrEqual(50);
        }
    });

    it('emits instants the backend accepts', () => {
        const { from, to } = buildCalendarWindow(new Date(2026, 10, 6));

        expect(from).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
        expect(to).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });
});
