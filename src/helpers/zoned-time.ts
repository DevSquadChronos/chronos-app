interface WallClock {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
    let cached = formatters.get(timeZone);

    if (!cached) {
        cached = new Intl.DateTimeFormat('en-US', {
            timeZone,
            hourCycle: 'h23',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
        formatters.set(timeZone, cached);
    }

    return cached;
}

export function isValidTimeZone(timeZone: string): boolean {
    try {
        formatter(timeZone);
        return true;
    } catch {
        return false;
    }
}

function wallClockIn(instant: Date, timeZone: string): WallClock {
    const parts = Object.fromEntries(
        formatter(timeZone)
            .formatToParts(instant)
            .filter((part) => part.type !== 'literal')
            .map((part) => [part.type, Number(part.value)])
    );

    return {
        year: parts.year,
        month: parts.month,
        day: parts.day,
        hour: parts.hour,
        minute: parts.minute,
        second: parts.second
    };
}

const SEARCH_MS = 14 * 60 * 60 * 1000;

function offsetMs(instant: number, timeZone: string): number {
    const wall = wallClockIn(new Date(instant), timeZone);
    const asUtc = Date.UTC(
        wall.year,
        wall.month - 1,
        wall.day,
        wall.hour,
        wall.minute,
        wall.second
    );

    return asUtc - Math.floor(instant / 1000) * 1000;
}

function showsWall(instant: number, wall: number, timeZone: string): boolean {
    return instant + offsetMs(instant, timeZone) === wall;
}

export function zonedInstant(date: string, clock: string, timeZone: string): string {
    const [year, month, day] = date.split('-').map(Number);
    const [hour, minute] = clock.split(':').map(Number);
    const wall = Date.UTC(year, month - 1, day, hour, minute);

    const before = wall - offsetMs(wall - SEARCH_MS, timeZone);
    const after = wall - offsetMs(wall + SEARCH_MS, timeZone);
    const matches = [before, after].filter((instant) => showsWall(instant, wall, timeZone));
    const instant = matches.length > 0 ? Math.min(...matches) : before;

    return new Date(instant).toISOString();
}

export function zonedDate(instant: Date, timeZone: string): string {
    const { year, month, day } = wallClockIn(instant, timeZone);

    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function zonedClock(iso: string, timeZone: string): string {
    const { hour, minute } = wallClockIn(new Date(iso), timeZone);

    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function zonedDayWindow(date: string, timeZone: string): { from: string; to: string } {
    const [year, month, day] = date.split('-').map(Number);
    const next = new Date(Date.UTC(year, month - 1, day + 1));
    const nextDate = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;

    const from = zonedInstant(date, '00:00', timeZone);

    return { from, to: zonedInstant(nextDate, zonedClock(from, timeZone), timeZone) };
}

function shiftDate(date: string, days: number, months = 0): string {
    const [year, month, day] = date.split('-').map(Number);
    const shifted = new Date(Date.UTC(year, month - 1 + months, day + days));

    return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

export function isCalendarDate(date: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;

    return shiftDate(date, 0) === date;
}
