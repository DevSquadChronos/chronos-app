import { startOfDay } from './periods';
import { zonedCalendarDay, zonedParts } from './timezone';

export function localDayKey(value: Date | string): string {
    const { year, month, day } = zonedParts(new Date(value).getTime());

    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatRelativeDay(iso: string, now: Date = new Date()): string {
    const days = zonedCalendarDay(now) - zonedCalendarDay(iso);

    if (days <= 0) {
        return 'Today';
    }

    if (days === 1) {
        return 'Yesterday';
    }

    return `${days} days ago`;
}

export function formatClock(iso: string): string {
    const { hour, minute } = zonedParts(new Date(iso).getTime());

    return `${hour}:${String(minute).padStart(2, '0')}`;
}

export function formatEventDay(iso: string, now: Date = new Date()): string {
    return startOfDay(new Date(iso)) > startOfDay(now) ? 'Tomorrow' : 'Today';
}
