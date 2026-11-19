import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
import { z } from 'zod';
import { TrustedDate } from '@/main/services/clock';
import type { ShownTimeboxEntry } from '@/main/types/timebox';

const STORE_FILE_NAME = 'timebox-notifications.json';
const KEEP_REPORTED_MS = 7 * 86_400_000;

export type ShownTimeboxKey = Omit<ShownTimeboxEntry, 'reported' | 'shownAt'>;

const entrySchema = z.object({
    organizationSlug: z.string(),
    taskId: z.number().int(),
    kind: z.enum(['warning', 'limit']),
    period: z.string(),
    fingerprint: z.string(),
    reported: z.boolean(),
    shownAt: z.number()
});

function storePath(): string {
    return join(app.getPath('userData'), STORE_FILE_NAME);
}

function readEntries(): ShownTimeboxEntry[] {
    const filePath = storePath();

    if (!existsSync(filePath)) {
        return [];
    }

    try {
        const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'));

        if (!Array.isArray(parsed)) {
            return [];
        }

        return parsed.flatMap((entry) => {
            const result = entrySchema.safeParse(entry);

            return result.success ? [result.data] : [];
        });
    } catch {
        return [];
    }
}

function writeEntries(entries: ShownTimeboxEntry[]): void {
    try {
        writeFileSync(storePath(), JSON.stringify(entries));
    } catch (error) {
        console.error(
            '[timebox] shown store write failed',
            error instanceof Error ? error.message : 'unknown error'
        );
    }
}

function matches(entry: ShownTimeboxEntry, key: ShownTimeboxKey): boolean {
    return (
        entry.organizationSlug === key.organizationSlug &&
        entry.taskId === key.taskId &&
        entry.kind === key.kind &&
        entry.period === key.period &&
        entry.fingerprint === key.fingerprint
    );
}

export function hasShown(key: ShownTimeboxKey): boolean {
    return readEntries().some((entry) => matches(entry, key));
}

export function recordShown(key: ShownTimeboxKey, now: number = new TrustedDate().now()): void {
    const entries = readEntries();

    if (entries.some((entry) => matches(entry, key))) {
        return;
    }

    const kept = entries.filter(
        (entry) => !entry.reported || now - entry.shownAt <= KEEP_REPORTED_MS
    );

    writeEntries([...kept, { ...key, reported: false, shownAt: now }]);
}

export function markReported(key: ShownTimeboxKey): void {
    writeEntries(
        readEntries().map((entry) => (matches(entry, key) ? { ...entry, reported: true } : entry))
    );
}

export function listUnreported(): ShownTimeboxEntry[] {
    return readEntries().filter((entry) => !entry.reported);
}

export function clearForTask(organizationSlug: string, taskId: number): void {
    const entries = readEntries();
    const kept = entries.filter(
        (entry) => entry.organizationSlug !== organizationSlug || entry.taskId !== taskId
    );

    if (kept.length !== entries.length) {
        writeEntries(kept);
    }
}

export function deleteStore(): void {
    const filePath = storePath();

    if (!existsSync(filePath)) {
        return;
    }

    try {
        unlinkSync(filePath);
    } catch {}
}
