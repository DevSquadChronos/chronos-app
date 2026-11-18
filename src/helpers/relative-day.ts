import { startOfDay } from './periods';

const DAY_MS = 86_400_000;

export function localDayKey(value: Date | string): string {
    const date = new Date(value);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${date.getFullYear()}-${month}-${day}`;
}

export function formatRelativeDay(iso: string, now: Date = new Date()): string {
    const days = Math.round(
        (startOfDay(now).getTime() - startOfDay(new Date(iso)).getTime()) / DAY_MS
    );

    if (days <= 0) {
        return 'Today';
    }

    if (days === 1) {
        return 'Yesterday';
    }

    return `${days} days ago`;
}

export function formatClock(iso: string): string {
    const date = new Date(iso);

    return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function formatEventDay(iso: string, now: Date = new Date()): string {
    return startOfDay(new Date(iso)) > startOfDay(now) ? 'Tomorrow' : 'Today';
}
