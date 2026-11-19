import type { Timebox, TimeboxAlert } from '@/contracts/timebox';

export type TimeboxTranslate = (key: string, params?: Record<string, string | number>) => string;

export const TIMEBOX_WARNING_MS = 600_000;

export const TIMEBOX_LIMIT_OPTIONS_MIN = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480];

const MINUTE_MS = 60_000;

export interface TimeboxTrackedTime {
    todayMs: number;
    trackedSecondsToday: number;
    trackedSecondsAllTime: number;
}

export function timeboxUsedMs(
    timebox: Pick<Timebox, 'counts'>,
    { todayMs, trackedSecondsToday, trackedSecondsAllTime }: TimeboxTrackedTime
): number {
    if (timebox.counts === 'today') {
        return todayMs;
    }

    return Math.max(0, trackedSecondsAllTime - trackedSecondsToday) * 1000 + todayMs;
}

export function timeboxLeftMs(timebox: Pick<Timebox, 'limitSeconds'>, usedMs: number): number {
    return timebox.limitSeconds * 1000 - usedMs;
}

export function formatTimeboxMinutes(minutes: number): string {
    const total = Math.max(0, Math.round(minutes));
    const hours = Math.floor(total / 60);
    const rest = total % 60;

    if (!hours) {
        return `${rest}m`;
    }

    return rest ? `${hours}h ${String(rest).padStart(2, '0')}m` : `${hours}h`;
}

export function timeboxLeftLabel(leftMs: number, t: TimeboxTranslate): string {
    const duration = formatTimeboxMinutes(Math.abs(leftMs) / MINUTE_MS);

    return leftMs > 0 ? t('timebox.left', { duration }) : t('timebox.over', { duration });
}

export function timeboxAlertText(
    alert: TimeboxAlert,
    t: TimeboxTranslate
): { title: string; body: string } {
    const limit = formatTimeboxMinutes(alert.limitSeconds / 60);

    if (alert.kind === 'warning') {
        return {
            title: t('timebox.warning.title'),
            body: t('timebox.warning.body', { task: alert.taskTitle, limit })
        };
    }

    return {
        title: t('timebox.reached.title'),
        body: t('timebox.reached.body', {
            task: alert.taskTitle,
            limit,
            state: t(alert.paused ? 'timebox.paused' : 'timebox.running')
        })
    };
}
