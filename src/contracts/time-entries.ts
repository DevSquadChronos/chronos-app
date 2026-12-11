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
    source: string;
    project: TimelineEntryProject | null;
    task: TimelineEntryTask | null;
    clientSessionId: string | null;
}

export type ListTimeEntriesResult =
    { ok: true; entries: TimelineEntry[] } | { ok: false; error: TasksError };
