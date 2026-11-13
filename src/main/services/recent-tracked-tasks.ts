import { app } from 'electron';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TrustedDate } from '@/main/services/clock';

const RECENT_TASKS_FILE_NAME = 'recent-tasks.json';
const MAX_RECORDS = 20;

interface RecentTrackedTaskRecord {
    taskId: number;
    lastTrackedAt: string;
}

function recentTasksFilePath(): string {
    return join(app.getPath('userData'), RECENT_TASKS_FILE_NAME);
}

function isValidRecord(value: unknown): value is RecentTrackedTaskRecord {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<RecentTrackedTaskRecord>;

    return (
        typeof candidate.taskId === 'number' &&
        Number.isInteger(candidate.taskId) &&
        candidate.taskId > 0 &&
        typeof candidate.lastTrackedAt === 'string'
    );
}

function readRecentTasks(): RecentTrackedTaskRecord[] {
    const filePath = recentTasksFilePath();

    if (!existsSync(filePath)) return [];

    try {
        const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
        return Array.isArray(parsed) ? parsed.filter(isValidRecord) : [];
    } catch {
        return [];
    }
}

function writeRecentTasks(records: RecentTrackedTaskRecord[]): void {
    try {
        writeFileSync(recentTasksFilePath(), JSON.stringify(records));
    } catch {}
}

export function recordTaskTracked(taskId: number): void {
    const withoutTask = readRecentTasks().filter((record) => record.taskId !== taskId);
    const record: RecentTrackedTaskRecord = {
        taskId,
        lastTrackedAt: new TrustedDate().toISOString()
    };

    writeRecentTasks([record, ...withoutTask].slice(0, MAX_RECORDS));
}

export function getLastTrackedAtByTaskId(): Map<number, string> {
    return new Map(readRecentTasks().map((record) => [record.taskId, record.lastTrackedAt]));
}

export function listRecentTaskRecords(): RecentTrackedTaskRecord[] {
    return readRecentTasks();
}
