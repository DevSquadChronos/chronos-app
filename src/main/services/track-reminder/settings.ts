import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
import type { TrackReminderSettings } from '@/contracts/track-reminder';
import {
    DEFAULT_FIRST_REMINDER_MINUTES,
    MAX_FIRST_REMINDER_MINUTES,
    MIN_FIRST_REMINDER_MINUTES
} from '@/main/constants/track-reminder';

type Listener = (settings: TrackReminderSettings) => void;

const FILE_NAME = 'track-reminder.json';
const DEFAULT_ENABLED = false;

let cached: TrackReminderSettings | null = null;
const listeners = new Set<Listener>();

function filePath(): string {
    return join(app.getPath('userData'), FILE_NAME);
}

function defaults(): TrackReminderSettings {
    return { enabled: DEFAULT_ENABLED, firstReminderMinutes: DEFAULT_FIRST_REMINDER_MINUTES };
}

function readFromDisk(): TrackReminderSettings {
    const path = filePath();

    if (!existsSync(path)) {
        return defaults();
    }

    try {
        const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));

        if (typeof raw !== 'object' || raw === null) {
            return defaults();
        }

        const { enabled, firstReminderMinutes } = raw as Record<string, unknown>;

        return {
            enabled: typeof enabled === 'boolean' ? enabled : DEFAULT_ENABLED,
            firstReminderMinutes: Number.isInteger(firstReminderMinutes)
                ? Math.min(
                      MAX_FIRST_REMINDER_MINUTES,
                      Math.max(MIN_FIRST_REMINDER_MINUTES, firstReminderMinutes as number)
                  )
                : DEFAULT_FIRST_REMINDER_MINUTES
        };
    } catch {
        return defaults();
    }
}

export function getTrackReminderSettings(): TrackReminderSettings {
    cached ??= readFromDisk();

    return { ...cached };
}

export function isTrackReminderEnabled(): boolean {
    return getTrackReminderSettings().enabled;
}

function write(next: TrackReminderSettings): void {
    const current = getTrackReminderSettings();

    if (
        next.enabled === current.enabled &&
        next.firstReminderMinutes === current.firstReminderMinutes
    ) {
        return;
    }

    const path = filePath();
    const tmp = `${path}.tmp`;

    writeFileSync(tmp, JSON.stringify(next));
    renameSync(tmp, path);
    cached = next;

    for (const listener of [...listeners]) {
        try {
            listener({ ...next });
        } catch (error) {
            console.error('[track-reminder]', 'listener failed', error);
        }
    }
}

export function setTrackReminderEnabled(enabled: boolean): void {
    write({ ...getTrackReminderSettings(), enabled });
}

export function setTrackReminderFirstMinutes(minutes: number): void {
    if (
        !Number.isInteger(minutes) ||
        minutes < MIN_FIRST_REMINDER_MINUTES ||
        minutes > MAX_FIRST_REMINDER_MINUTES
    ) {
        throw new RangeError('first reminder minutes out of range');
    }

    write({ ...getTrackReminderSettings(), firstReminderMinutes: minutes });
}

export function onTrackReminderSettingsChange(listener: Listener): () => void {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
}

export function replaceTrackReminderSettings(next: TrackReminderSettings): void {
    write({ ...next });
}
