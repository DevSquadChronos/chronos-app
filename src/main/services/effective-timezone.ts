import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
import { isValidTimeZone, setActiveTimeZone } from '@/helpers/timezone';

const FILE_NAME = 'timezone.json';

let effective: string | null = null;
let listener: ((timezone: string | null) => void) | null = null;

function filePath(): string {
    return join(app.getPath('userData'), FILE_NAME);
}

function readCached(): string | null {
    try {
        const parsed: unknown = JSON.parse(readFileSync(filePath(), 'utf8'));
        const timezone =
            parsed !== null && typeof parsed === 'object'
                ? (parsed as { timezone?: unknown }).timezone
                : undefined;

        return isValidTimeZone(timezone) ? timezone : null;
    } catch {
        return null;
    }
}

export function setEffectiveTimezoneListener(
    next: ((timezone: string | null) => void) | null
): void {
    listener = next;
}

export function getEffectiveTimezone(): string | null {
    return effective;
}

export function loadEffectiveTimezone(): void {
    effective = readCached();
    setActiveTimeZone(effective);
}

export function applyEffectiveTimezone(timezone: string | null): void {
    if (timezone === null) {
        clearEffectiveTimezone();

        return;
    }

    if (!isValidTimeZone(timezone) || timezone === effective) {
        return;
    }

    effective = timezone;
    setActiveTimeZone(timezone);

    try {
        writeFileSync(filePath(), JSON.stringify({ timezone }));
    } catch (error) {
        console.error('[timezone] cache write failed', error);
    }

    listener?.(timezone);
}

export function clearEffectiveTimezone(): void {
    const hadTimezone = effective !== null;

    effective = null;
    setActiveTimeZone(null);

    if (existsSync(filePath())) {
        try {
            unlinkSync(filePath());
        } catch {
            //
        }
    }

    if (hadTimezone) {
        listener?.(null);
    }
}
