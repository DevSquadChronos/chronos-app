import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { formatRunningShort } from '@/helpers/duration';
import { formatZonedDate, zonedCalendarDay } from '@/helpers/timezone';
import i18n from '@/renderer/lib/i18n';
import { localeTag } from '@/renderer/lib/locale';
import { TrustedDate } from '@/renderer/lib/trusted-clock';

export {
    formatCountdown,
    formatElapsed,
    formatElapsedCompact,
    formatRunningShort
} from '@/helpers/duration';

export function cn(...inputs) {
    return twMerge(clsx(inputs));
}

export function formatDurationShort(ms) {
    if (!Number.isFinite(ms) || ms <= 0) {
        return '';
    }

    if (ms < 60_000) {
        return '<1m';
    }

    const totalMinutes = Math.floor(ms / 60_000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    }

    return `${minutes}m`;
}

export function formatTaskTime(ms, running = false) {
    return running ? formatRunningShort(ms) : formatDurationShort(ms);
}

export function formatLastTimed(iso, now = new TrustedDate()) {
    const days = zonedCalendarDay(now) - zonedCalendarDay(iso);

    if (days === 1) {
        return i18n.t('Yesterday');
    }

    const tag = localeTag(i18n.language);

    if (days > 1 && days < 7) {
        return formatZonedDate(iso, { weekday: 'short' }, undefined, tag);
    }

    return formatZonedDate(iso, { month: 'short', day: 'numeric' }, undefined, tag);
}

function getInitial(name) {
    return Array.from(name)[0] ?? '';
}

export function getInitials(fullName) {
    const names = fullName.trim().split(/\s+/u).filter(Boolean);

    if (names.length === 0) {
        return '';
    }

    if (names.length === 1) {
        return getInitial(names[0]).toUpperCase();
    }

    const firstInitial = getInitial(names[0]);
    const lastInitial = getInitial(names.at(-1) ?? '');

    return `${firstInitial}${lastInitial}`.toUpperCase();
}
