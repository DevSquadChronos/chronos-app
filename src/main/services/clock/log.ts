import { app } from 'electron';
import { appendFileSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { ClockChange } from '@/main/types/clock';

export function clockLogPath(): string {
    return join(app.getPath('userData'), 'clock-changes.log');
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

        if (currentSize(path) + Buffer.byteLength(line) > 256 * 1024) {
            renameSync(path, `${path}.1`);
        }

        appendFileSync(path, line, { mode: 0o600 });
    } catch (error) {
        console.error('[clock] could not write the clock change log', error);
    }
}
