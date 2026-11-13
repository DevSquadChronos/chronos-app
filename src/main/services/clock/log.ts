import { app } from 'electron';
import { appendFileSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CLOCK_LOG_FILE, CLOCK_LOG_MAX_BYTES } from '@/main/constants/clock';
import type { ClockChange } from '@/main/types/clock';

export function clockLogPath(): string {
    return join(app.getPath('userData'), CLOCK_LOG_FILE);
}

function currentSize(path: string): number {
    try {
        return statSync(path).size;
    } catch {
        return 0;
    }
}

export function logClockChange(change: ClockChange): void {
    console.warn('[clock] OS clock changed', change);

    try {
        const path = clockLogPath();
        const line = `${JSON.stringify(change)}\n`;

        if (currentSize(path) + Buffer.byteLength(line) > CLOCK_LOG_MAX_BYTES) {
            renameSync(path, `${path}.1`);
        }

        appendFileSync(path, line, { mode: 0o600 });
    } catch (error) {
        console.error('[clock] could not write the clock change log', error);
    }
}
