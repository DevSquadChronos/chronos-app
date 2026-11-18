import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';

const SHOWN_IDS_FILE_NAME = 'shown-alert-notifications.json';
const MAX_IDS = 200;

function shownIdsFilePath(): string {
    return join(app.getPath('userData'), SHOWN_IDS_FILE_NAME);
}

function readShownIds(): string[] {
    const filePath = shownIdsFilePath();

    if (!existsSync(filePath)) {
        return [];
    }

    try {
        const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'));

        return Array.isArray(parsed)
            ? parsed.filter((id): id is string => typeof id === 'string')
            : [];
    } catch {
        return [];
    }
}

function writeShownIds(ids: string[]): void {
    try {
        writeFileSync(shownIdsFilePath(), JSON.stringify(ids));
    } catch {}
}

export function hasSeenNotification(id: string): boolean {
    return readShownIds().includes(id);
}

export function recordNotificationShown(id: string): void {
    const withoutId = readShownIds().filter((existing) => existing !== id);

    writeShownIds([id, ...withoutId].slice(0, MAX_IDS));
}
