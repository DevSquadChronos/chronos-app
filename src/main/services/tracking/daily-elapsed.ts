import type { WorkspaceTask } from '@/contracts/organizations';
import type { TrackingSnapshot } from '@/contracts/tracking';
import { localDayKey } from '@/helpers/relative-day';
import { TrustedDate } from '@/main/services/clock';

let dailyMs = new Map<number, number>();
let lastSession: { sessionId: string; taskId: number; elapsedMs: number } | null = null;
let day: string | null = null;
let localGainAt = new Map<number, number>();

const BACKEND_LAG_GRACE_MS = 120_000;

function localDay(): string {
    return localDayKey(new TrustedDate());
}

function sessionElapsedMs(snapshot: TrackingSnapshot): number {
    if (snapshot.status === 'running' && snapshot.runningSince !== null) {
        return snapshot.durationMs + Math.max(0, new TrustedDate().now() - snapshot.runningSince);
    }

    return snapshot.durationMs;
}

export function noteSessionChange(snapshot: TrackingSnapshot | null): void {
    const currentSessionId = snapshot?.sessionId ?? null;

    if (lastSession && lastSession.sessionId !== currentSessionId) {
        dailyMs.set(
            lastSession.taskId,
            (dailyMs.get(lastSession.taskId) ?? 0) + lastSession.elapsedMs
        );
        localGainAt.set(lastSession.taskId, Date.now());
    }

    lastSession = snapshot
        ? {
              sessionId: snapshot.sessionId,
              taskId: snapshot.task.id,
              elapsedMs: sessionElapsedMs(snapshot)
          }
        : null;
}

export function totalElapsedMs(snapshot: TrackingSnapshot): number {
    return (dailyMs.get(snapshot.task.id) ?? 0) + sessionElapsedMs(snapshot);
}

export function hasDailyBase(taskId: number): boolean {
    return dailyMs.has(taskId);
}

export function getDailyBaselineMs(taskId: number): number {
    return dailyMs.get(taskId) ?? 0;
}

function baselineMs(task: WorkspaceTask, snapshot: TrackingSnapshot | null): number {
    const trackedMs = task.trackedSecondsToday * 1000;

    return task.id === snapshot?.task.id ? Math.max(0, trackedMs - snapshot.durationMs) : trackedMs;
}

export function seedDailyMs(tasks: WorkspaceTask[], snapshot: TrackingSnapshot | null): void {
    for (const task of tasks) {
        if (dailyMs.has(task.id)) {
            continue;
        }

        dailyMs.set(task.id, baselineMs(task, snapshot));
    }
}

export function reseedDailyMs(tasks: WorkspaceTask[], snapshot: TrackingSnapshot | null): void {
    for (const task of tasks) {
        const backendMs = baselineMs(task, snapshot);
        const localMs = dailyMs.get(task.id);
        const gainedAt = localGainAt.get(task.id);
        const backendMayLag =
            localMs !== undefined &&
            gainedAt !== undefined &&
            Date.now() - gainedAt < BACKEND_LAG_GRACE_MS;

        dailyMs.set(task.id, backendMayLag ? Math.max(localMs, backendMs) : backendMs);
    }
}

export function resetDailyElapsed(): void {
    dailyMs = new Map();
    localGainAt = new Map();
    lastSession = null;
    day = null;
}

export function resetIfNewDay(): boolean {
    const today = localDay();

    if (day === today) {
        return false;
    }

    const rolledOver = day !== null;

    if (rolledOver) {
        resetDailyElapsed();
    }

    day = today;

    return rolledOver;
}
