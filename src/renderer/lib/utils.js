import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export { formatCountdown, formatElapsed } from '../../helpers/duration';

export function cn(...inputs) {
    return twMerge(clsx(inputs));
}

export function displayNameFromEmail(email) {
    if (!email) return '';

    return email
        .split('@')[0]
        .split(/[._-]+/)
        .filter(Boolean)
        .map((part) => part[0].toUpperCase() + part.slice(1))
        .join(' ');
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
