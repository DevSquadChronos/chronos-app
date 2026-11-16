import { app } from 'electron';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

type Listener = (enabled: boolean) => void;

const FILE_NAME = 'track-reminder.json';
const DEFAULT_ENABLED = true;

const fileSchema = z.object({ enabled: z.boolean() });

let cached: boolean | null = null;
const listeners = new Set<Listener>();

function filePath(): string {
    return join(app.getPath('userData'), FILE_NAME);
}

function readFromDisk(): boolean {
    const path = filePath();

    if (!existsSync(path)) return DEFAULT_ENABLED;

    try {
        const parsed = fileSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')));
        return parsed.success ? parsed.data.enabled : DEFAULT_ENABLED;
    } catch {
        return DEFAULT_ENABLED;
    }
}

export function isTrackReminderEnabled(): boolean {
    cached ??= readFromDisk();
    return cached;
}

export function setTrackReminderEnabled(enabled: boolean): void {
    if (enabled === isTrackReminderEnabled()) return;

    const path = filePath();
    const tmp = `${path}.tmp`;

    writeFileSync(tmp, JSON.stringify({ enabled }));
    renameSync(tmp, path);
    cached = enabled;

    for (const listener of [...listeners]) {
        try {
            listener(enabled);
        } catch (error) {
            console.error('[track-reminder]', 'listener failed', error);
        }
    }
}

export function onTrackReminderEnabledChange(listener: Listener): () => void {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
}
