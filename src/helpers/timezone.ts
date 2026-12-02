const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export interface ZonedParts {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
}

let activeZone: string | null = null;
const formatters = new Map<string, Intl.DateTimeFormat>();

export function isValidTimeZone(timeZone: unknown): timeZone is string {
    if (typeof timeZone !== 'string' || timeZone === '') {
        return false;
    }

    try {
        new Intl.DateTimeFormat('en-US', { timeZone });

        return true;
    } catch {
        return false;
    }
}

export function systemTimeZone(): string {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export function setActiveTimeZone(timeZone: string | null): void {
    activeZone = isValidTimeZone(timeZone) ? timeZone : null;
}

export function activeTimeZone(): string {
    return activeZone ?? systemTimeZone();
}

function formatterFor(timeZone: string): Intl.DateTimeFormat {
    let formatter = formatters.get(timeZone);

    if (!formatter) {
        formatter = new Intl.DateTimeFormat('en-US', {
            timeZone,
            hourCycle: 'h23',
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: 'numeric',
            minute: 'numeric',
            second: 'numeric'
        });
        formatters.set(timeZone, formatter);
    }

    return formatter;
}

export function zonedParts(ms: number, timeZone: string = activeTimeZone()): ZonedParts {
    const values: Record<string, number> = {};

    for (const part of formatterFor(timeZone).formatToParts(ms)) {
        if (part.type !== 'literal') {
            values[part.type] = Number(part.value);
        }
    }

    return {
        year: values.year,
        month: values.month - 1,
        day: values.day,
        hour: values.hour % 24,
        minute: values.minute,
        second: values.second
    };
}

function offsetAt(ms: number, timeZone: string): number {
    const { year, month, day, hour, minute, second } = zonedParts(ms, timeZone);

    return Date.UTC(year, month, day, hour, minute, second) - Math.floor(ms / 1000) * 1000;
}

export function zonedDayStart(
    year: number,
    month: number,
    day: number,
    timeZone: string = activeTimeZone()
): number {
    const wall = Date.UTC(year, month, day);
    const wanted = new Date(wall);
    const candidates = [
        wall - offsetAt(wall - DAY_MS, timeZone),
        wall - offsetAt(wall + DAY_MS, timeZone)
    ];
    const exact = candidates.filter((candidate) => {
        const parts = zonedParts(candidate, timeZone);

        return (
            parts.year === wanted.getUTCFullYear() &&
            parts.month === wanted.getUTCMonth() &&
            parts.day === wanted.getUTCDate() &&
            parts.hour === 0 &&
            parts.minute === 0
        );
    });

    return exact.length > 0 ? Math.min(...exact) : Math.max(...candidates);
}

export function startOfZonedDay(date: Date, timeZone: string = activeTimeZone()): Date {
    const { year, month, day } = zonedParts(date.getTime(), timeZone);

    return new Date(zonedDayStart(year, month, day, timeZone));
}

export function addZonedDays(date: Date, days: number, timeZone: string = activeTimeZone()): Date {
    const { year, month, day } = zonedParts(date.getTime(), timeZone);

    return new Date(zonedDayStart(year, month, day + days, timeZone));
}

export function zonedMonthStart(
    date: Date,
    monthOffset: number,
    timeZone: string = activeTimeZone()
): Date {
    const { year, month } = zonedParts(date.getTime(), timeZone);

    return new Date(zonedDayStart(year, month + monthOffset, 1, timeZone));
}

export function zonedWeekday(date: Date, timeZone: string = activeTimeZone()): number {
    const { year, month, day } = zonedParts(date.getTime(), timeZone);

    return new Date(Date.UTC(year, month, day)).getUTCDay();
}

export function zonedCalendarDay(
    value: Date | string,
    timeZone: string = activeTimeZone()
): number {
    const { year, month, day } = zonedParts(new Date(value).getTime(), timeZone);

    return Date.UTC(year, month, day) / DAY_MS;
}

export function msUntilNextZonedDay(now: number, timeZone: string = activeTimeZone()): number {
    return addZonedDays(new Date(now), 1, timeZone).getTime() - now;
}

export function formatZonedDate(
    value: Date | string,
    options: Intl.DateTimeFormatOptions,
    timeZone: string = activeTimeZone(),
    locale: string = 'en-US'
): string {
    return new Date(value).toLocaleDateString(locale, { ...options, timeZone });
}
