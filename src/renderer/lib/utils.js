import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { formatRunningShort } from '@/helpers/duration';
import { startOfDay } from '@/helpers/periods';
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

const DAY_MS = 86_400_000;

export function formatLastTimed(iso, now = new TrustedDate()) {
    const date = new Date(iso);
    const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);

    if (days === 1) {
        return 'Yesterday';
    }

    if (days > 1 && days < 7) {
        return date.toLocaleDateString('en-US', { weekday: 'short' });
    }

    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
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
