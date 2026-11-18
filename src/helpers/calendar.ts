import type { PeriodWindow } from './periods';

function pad(value: number): string {
    return String(value).padStart(2, '0');
}

export function localDate(date: Date): string {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function localClock(iso: string): string {
    const date = new Date(iso);

    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function isCalendarDate(date: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return false;
    }

    const [year, month, day] = date.split('-').map(Number);

    return localDate(new Date(year, month - 1, day)) === date;
}

export function localDayWindow(date: string): PeriodWindow {
    const [year, month, day] = date.split('-').map(Number);

    return {
        from: new Date(year, month - 1, day).toISOString(),
        to: new Date(year, month - 1, day + 1).toISOString()
    };
}
