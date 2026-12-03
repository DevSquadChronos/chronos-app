import type { PeriodWindow } from './periods';
import { zonedDayStart, zonedParts } from './timezone';

function pad(value: number): string {
    return String(value).padStart(2, '0');
}

export function localDate(date: Date): string {
    const { year, month, day } = zonedParts(date.getTime());

    return `${year}-${pad(month + 1)}-${pad(day)}`;
}

export function localClock(iso: string): string {
    const { hour, minute } = zonedParts(new Date(iso).getTime());

    return `${pad(hour)}:${pad(minute)}`;
}

export function isCalendarDate(date: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return false;
    }

    const [year, month, day] = date.split('-').map(Number);
    const check = new Date(Date.UTC(year, month - 1, day));

    return (
        check.getUTCFullYear() === year &&
        check.getUTCMonth() === month - 1 &&
        check.getUTCDate() === day
    );
}

export function localDayWindow(date: string): PeriodWindow {
    const [year, month, day] = date.split('-').map(Number);

    return {
        from: new Date(zonedDayStart(year, month - 1, day)).toISOString(),
        to: new Date(zonedDayStart(year, month - 1, day + 1)).toISOString()
    };
}
