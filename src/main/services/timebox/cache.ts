import type { WorkspaceTask } from '@/contracts/organizations';
import type { Timebox } from '@/contracts/timebox';
import type { CachedTimebox } from '@/main/types/timebox';

type CachedTask = Omit<CachedTimebox, 'timebox'> & { timebox: Timebox | null };

let cache = new Map<string, Map<number, CachedTask>>();
let onReplaced: (() => void) | null = null;

export function setTimeboxesReplacedListener(listener: (() => void) | null): void {
    onReplaced = listener;
}

export function replaceTimeboxes(
    organizationSlug: string,
    tasks: WorkspaceTask[],
    fetchedDay: string
): void {
    const entries = new Map<number, CachedTask>();

    for (const task of tasks) {
        entries.set(task.id, {
            organizationSlug,
            taskId: task.id,
            taskTitle: task.title,
            timebox: task.timebox,
            trackedSecondsToday: task.trackedSecondsToday,
            trackedSecondsAllTime: task.trackedSecondsAllTime,
            fetchedDay
        });
    }

    cache.set(organizationSlug, entries);
    onReplaced?.();
}

export function getCachedTimebox(organizationSlug: string, taskId: number): CachedTimebox | null {
    const entry = cache.get(organizationSlug)?.get(taskId);

    return entry?.timebox ? { ...entry, timebox: entry.timebox } : null;
}

export function patchCachedTimebox(
    organizationSlug: string,
    taskId: number,
    timebox: Timebox | null
): void {
    const entry = cache.get(organizationSlug)?.get(taskId);

    if (entry) {
        entry.timebox = timebox;
    }
}

export function clearTimeboxCache(): void {
    cache = new Map();
}

export function isFreshForToday(entry: CachedTimebox, todayKey: string): boolean {
    return entry.fetchedDay === todayKey;
}
