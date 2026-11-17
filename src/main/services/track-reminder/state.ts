import { app } from 'electron';
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { TrackReminderState } from '@/main/types/track-reminder';
import { freshState } from './policy';

const FILE_NAME = 'track-reminder-state.json';

const stateSchema = z.object({
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    shownToday: z.number().int().min(0),
    suppressedUntil: z.number().finite().min(0)
});

function filePath(): string {
    return join(app.getPath('userData'), FILE_NAME);
}

export function readReminderState(now: number): TrackReminderState {
    const path = filePath();

    if (!existsSync(path)) return freshState(now);

    try {
        const parsed = stateSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')));

        return parsed.success ? parsed.data : freshState(now);
    } catch {
        return freshState(now);
    }
}

export function writeReminderState(state: TrackReminderState): void {
    try {
        const path = filePath();
        const tmp = `${path}.tmp`;

        writeFileSync(tmp, JSON.stringify(state));
        renameSync(tmp, path);
    } catch (error) {
        console.error('[track-reminder] state write failed', error);
    }
}

export function forgetReminderState(): void {
    try {
        const path = filePath();

        if (existsSync(path)) unlinkSync(path);
    } catch {}
}
