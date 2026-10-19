import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { startOfDay } from '@/helpers/periods';

export { formatCountdown, formatElapsed, formatElapsedCompact } from '@/helpers/duration';

export function cn(...inputs) {
    return twMerge(clsx(inputs));
}

export function formatDurationShort(ms) {
    if (!Number.isFinite(ms) || ms < 1000) return '';

    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    if (hours > 0) return `${hours}h ${minutes}m`;
    if (minutes > 0) return `${minutes}m`;

    return `${totalSeconds}s`;
}

const DAY_MS = 86_400_000;

export function formatLastTimed(iso, now = new Date()) {
    const date = new Date(iso);
    const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);

    if (days === 1) return 'Yesterday';
    if (days > 1 && days < 7) return date.toLocaleDateString('en-US', { weekday: 'short' });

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
