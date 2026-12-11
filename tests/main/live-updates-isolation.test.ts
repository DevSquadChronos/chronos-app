import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(import.meta.dirname, '../../src/main');

const GUARDED = [
    'services/tracking',
    'services/sync',
    'services/time-report',
    'services/screenshot',
    'services/activity-report',
    'services/activity.ts',
    'services/idle.ts',
    'ipc/tracking.ts'
];

function sourceFiles(path: string): string[] {
    if (!statSync(path).isDirectory()) {
        return [path];
    }

    return readdirSync(path).flatMap((entry) => sourceFiles(join(path, entry)));
}

describe('live updates isolation (DTT-164)', () => {
    it.each(GUARDED)('%s never imports the live updates service', (guarded) => {
        const files = sourceFiles(join(SRC, guarded));

        expect(files.length).toBeGreaterThan(0);

        for (const file of files) {
            expect(readFileSync(file, 'utf8'), file).not.toMatch(/live-updates/);
        }
    });
});
