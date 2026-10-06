import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export { formatCountdown, formatElapsed } from '@/helpers/duration';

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
