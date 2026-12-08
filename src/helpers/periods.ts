import { addZonedDays, startOfZonedDay, zonedMonthStart, zonedWeekday } from './timezone';

export const TIME_SUMMARY_PERIOD = {
    TODAY: 'today',
    WEEK: 'week',
    PREVIOUS_WEEK: 'previous_week',
    MONTH: 'month',
    PREVIOUS_MONTH: 'previous_month'
} as const;

export type TimeSummaryPeriod = (typeof TIME_SUMMARY_PERIOD)[keyof typeof TIME_SUMMARY_PERIOD];

export interface PeriodWindow {
    from: string;
    to: string;
}

export type PeriodWindows = Record<TimeSummaryPeriod, PeriodWindow>;

export function startOfDay(date: Date): Date {
    return startOfZonedDay(date);
}

function addDays(date: Date, days: number): Date {
    return addZonedDays(date, days);
}

function addMonths(firstOfMonth: Date, months: number): Date {
    return zonedMonthStart(firstOfMonth, months);
}

function startOfWeek(date: Date): Date {
    return addDays(startOfDay(date), -((zonedWeekday(date) + 6) % 7));
}

function startOfMonth(date: Date): Date {
    return zonedMonthStart(date, 0);
}

function window(from: Date, to: Date): PeriodWindow {
    return { from: from.toISOString(), to: to.toISOString() };
}

export function buildPeriodWindows(now: Date = new Date()): PeriodWindows {
    const day = startOfDay(now);
    const week = startOfWeek(now);
    const month = startOfMonth(now);

    return {
        [TIME_SUMMARY_PERIOD.TODAY]: window(day, addDays(day, 1)),
        [TIME_SUMMARY_PERIOD.WEEK]: window(week, addDays(week, 7)),
        [TIME_SUMMARY_PERIOD.PREVIOUS_WEEK]: window(addDays(week, -7), week),
        [TIME_SUMMARY_PERIOD.MONTH]: window(month, addMonths(month, 1)),
        [TIME_SUMMARY_PERIOD.PREVIOUS_MONTH]: window(addMonths(month, -1), month)
    };
}

export function buildCalendarWindow(now: Date = new Date()): PeriodWindow {
    const day = startOfDay(now);

    return window(day, addDays(day, 2));
}
