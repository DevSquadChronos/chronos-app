import type { TasksError } from './organizations';

export interface TimelineEntryProject {
    id: number | null;
    name: string;
}

export interface TimelineEntryTask {
    id: number;
    title: string;
}

export interface TimelineEntry {
    id: number;
    startedAt: string;
    endedAt: string | null;
    trackedSeconds: number;
    project: TimelineEntryProject;
    task: TimelineEntryTask | null;
    clientSessionId: string | null;
    version?: string;
}

export type ListTimeEntriesResult =
    { ok: true; entries: TimelineEntry[] } | { ok: false; error: TasksError };
