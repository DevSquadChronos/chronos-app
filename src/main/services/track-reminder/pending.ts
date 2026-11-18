import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
import { z } from 'zod';
import type { TrackReminderSettings } from '@/contracts/track-reminder';
import {
    MAX_FIRST_REMINDER_MINUTES,
    MIN_FIRST_REMINDER_MINUTES
} from '@/main/constants/track-reminder';

const FILE_NAME = 'track-reminder-pending.json';

const pendingSchema = z
    .object({
        enabled: z.boolean().optional(),
        firstReminderMinutes: z
            .number()
            .int()
            .min(MIN_FIRST_REMINDER_MINUTES)
            .max(MAX_FIRST_REMINDER_MINUTES)
            .optional()
    })
    .strict();

let cached: Partial<TrackReminderSettings> | null = null;

function filePath(): string {
    return join(app.getPath('userData'), FILE_NAME);
}

export function readPendingPreferences(): Partial<TrackReminderSettings> {
    if (cached !== null) {
        return { ...cached };
    }

    const path = filePath();
    let value: Partial<TrackReminderSettings> = {};

    if (existsSync(path)) {
        try {
            const parsed = pendingSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')));

            if (parsed.success) {
                value = parsed.data;
            }
        } catch {}
    }

    cached = value;

    return { ...value };
}

export function writePendingPreferences(value: Partial<TrackReminderSettings>): void {
    cached = { ...value };

    if (Object.keys(value).length === 0) {
        forgetFile();

        return;
    }

    try {
        const path = filePath();
        const tmp = `${path}.tmp`;

        writeFileSync(tmp, JSON.stringify(value));
        renameSync(tmp, path);
    } catch (error) {
        console.error('[track-reminder] pending write failed', error);
    }
}

function forgetFile(): void {
    try {
        const path = filePath();

        if (existsSync(path)) {
            unlinkSync(path);
        }
    } catch {}
}

export function forgetPendingPreferences(): void {
    cached = null;
    forgetFile();
}
