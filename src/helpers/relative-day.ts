import { startOfDay } from './periods';
import { zonedCalendarDay, zonedParts } from './timezone';

export type RelativeDayTranslate = (key: string, params?: { count?: number }) => string;

export function localDayKey(value: Date | string): string {
    const { year, month, day } = zonedParts(new Date(value).getTime());

    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatRelativeDay(
    iso: string,
    t: RelativeDayTranslate,
    now: Date = new Date()
): string {
    const days = zonedCalendarDay(now) - zonedCalendarDay(iso);

    if (days <= 0) {
        return t('Today');
    }

    if (days === 1) {
        return t('Yesterday');
    }

    return t('{{count}} days ago', { count: days });
}

export function formatClock(iso: string): string {
    const { hour, minute } = zonedParts(new Date(iso).getTime());

    return `${hour}:${String(minute).padStart(2, '0')}`;
}

export function formatEventDay(
    iso: string,
    t: RelativeDayTranslate,
    now: Date = new Date()
): string {
    return startOfDay(new Date(iso)) > startOfDay(now) ? t('Tomorrow') : t('Today');
}
