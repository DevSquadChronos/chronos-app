import { startOfDay } from './periods';

const DAY_MS = 86_400_000;

export type RelativeDayTranslate = (key: string, params?: { count?: number }) => string;

export function localDayKey(value: Date | string): string {
    const date = new Date(value);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${date.getFullYear()}-${month}-${day}`;
}

export function formatRelativeDay(
    iso: string,
    t: RelativeDayTranslate,
    now: Date = new Date()
): string {
    const days = Math.round(
        (startOfDay(now).getTime() - startOfDay(new Date(iso)).getTime()) / DAY_MS
    );

    if (days <= 0) {
        return t('relativeDay.today');
    }

    if (days === 1) {
        return t('relativeDay.yesterday');
    }

    return t('relativeDay.daysAgo', { count: days });
}

export function formatClock(iso: string): string {
    const date = new Date(iso);

    return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function formatEventDay(
    iso: string,
    t: RelativeDayTranslate,
    now: Date = new Date()
): string {
    return startOfDay(new Date(iso)) > startOfDay(now)
        ? t('relativeDay.tomorrow')
        : t('relativeDay.today');
}
