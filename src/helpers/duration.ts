export interface DurationParts {
    hours: number;
    minutes: number;
    seconds: number;
}

export function splitDuration(ms: number): DurationParts {
    const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
    const totalSeconds = Math.floor(safeMs / 1000);

    return {
        hours: Math.floor(totalSeconds / 3600),
        minutes: Math.floor((totalSeconds % 3600) / 60),
        seconds: totalSeconds % 60
    };
}

export function formatElapsed(ms: number): string {
    const { hours, minutes, seconds } = splitDuration(ms);

    return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
}

export function formatElapsedCompact(ms: number): string {
    const { hours, minutes, seconds } = splitDuration(ms);
    const pad = (value: number): string => String(value).padStart(2, '0');

    return hours > 0
        ? `${hours}:${pad(minutes)}:${pad(seconds)}`
        : `${pad(minutes)}:${pad(seconds)}`;
}

export function formatRunningShort(ms: number): string {
    const { hours, minutes, seconds } = splitDuration(ms);
    const pad = (value: number): string => String(value).padStart(2, '0');

    return hours > 0 ? `${hours}h${pad(minutes)}` : `${pad(minutes)}:${pad(seconds)}`;
}

export function formatCountdown(ms: number): string {
    const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
    const totalSeconds = Math.ceil(safeMs / 1000);

    return totalSeconds <= 60 ? String(totalSeconds) : formatElapsedCompact(totalSeconds * 1000);
}
