import type { TrayRecentTask } from '@/contracts/tray';
import type { TrackingSnapshot } from '@/contracts/tracking';
import type { WorkspaceTask } from '@/contracts/organizations';

export const RECENT_TASKS_LIMIT = 3;

function toRecentTask(
    task: WorkspaceTask,
    snapshot: TrackingSnapshot,
    trackedSeconds: number
): TrayRecentTask {
    const tracked = task.id === snapshot.task.id;

    return {
        id: task.id,
        title: task.title,
        projectName: task.project.name,
        durationSeconds: tracked ? trackedSeconds : task.trackedSecondsToday,
        tracked
    };
}

function trackedFromSnapshot(snapshot: TrackingSnapshot, trackedSeconds: number): TrayRecentTask {
    return {
        id: snapshot.task.id,
        title: snapshot.task.title,
        projectName: snapshot.task.projectName,
        durationSeconds: trackedSeconds,
        tracked: true
    };
}

export function buildRecentTasks(
    tasks: WorkspaceTask[],
    snapshot: TrackingSnapshot,
    lastTrackedAt: Map<number, string>,
    trackedSeconds: number
): TrayRecentTask[] {
    const recencyOf = (task: WorkspaceTask): string | null =>
        lastTrackedAt.get(task.id) ?? task.lastTrackedAt;

    const ranked = tasks
        .filter((task) => recencyOf(task) !== null)
        .sort((a, b) => {
            const byRecency = (recencyOf(b) as string).localeCompare(recencyOf(a) as string);

            return byRecency !== 0 ? byRecency : a.id - b.id;
        })
        .slice(0, RECENT_TASKS_LIMIT)
        .map((task) => toRecentTask(task, snapshot, trackedSeconds));

    if (ranked.some((item) => item.tracked)) return ranked;

    const current = tasks.find((task) => task.id === snapshot.task.id);
    const tracked = current
        ? toRecentTask(current, snapshot, trackedSeconds)
        : trackedFromSnapshot(snapshot, trackedSeconds);

    return [...ranked.slice(0, RECENT_TASKS_LIMIT - 1), tracked];
}
