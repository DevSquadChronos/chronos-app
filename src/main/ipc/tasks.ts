import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { listOrganizationTasks } from '@/main/services/workspace';
import { getLastTrackedAtByTaskId } from '@/main/services/recent-tracked-tasks';
import { listClosedUnsyncedToday } from '@/main/services/tracking';
import { readSession } from '@/main/services/storage';
import { withSession } from './with-session';
import {
    TASKS_ERROR_CODE,
    type ListTasksResult,
    type WorkspaceTask
} from '@/contracts/organizations';

function withRecency(tasks: WorkspaceTask[]): WorkspaceTask[] {
    let lastTrackedAtByTaskId: Map<number, string>;

    try {
        lastTrackedAtByTaskId = getLastTrackedAtByTaskId();
    } catch {
        lastTrackedAtByTaskId = new Map();
    }

    return tasks.map((task) => ({
        ...task,
        lastTrackedAt: lastTrackedAtByTaskId.get(task.id) ?? null
    }));
}

function withUnsyncedToday(tasks: WorkspaceTask[], organizationSlug: string): WorkspaceTask[] {
    const stored = readSession();

    if (!stored) return tasks;

    let unsyncedMsByTaskId: Map<number, number>;

    try {
        unsyncedMsByTaskId = new Map();

        for (const session of listClosedUnsyncedToday(stored.userId, organizationSlug)) {
            unsyncedMsByTaskId.set(
                session.taskId,
                (unsyncedMsByTaskId.get(session.taskId) ?? 0) + session.durationMs
            );
        }
    } catch {
        return tasks;
    }

    return tasks.map((task) => {
        const unsyncedMs = unsyncedMsByTaskId.get(task.id);

        if (!unsyncedMs) return task;

        return {
            ...task,
            trackedSecondsToday: task.trackedSecondsToday + Math.round(unsyncedMs / 1000)
        };
    });
}

const organizationSlugSchema = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-]*$/);

const listTasksPayloadSchema = z.object({
    organizationSlug: organizationSlugSchema
});

export function registerTaskHandlers(ipc: IpcMain, getWindow: () => BrowserWindow | null): void {
    ipc.handle('tasks:list', async (_event, payload: unknown): Promise<ListTasksResult> => {
        const parsed = listTasksPayloadSchema.safeParse(payload);

        if (!parsed.success) {
            return { ok: false, error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR } };
        }

        const { organizationSlug } = parsed.data;
        const result = await withSession(getWindow, (token) =>
            listOrganizationTasks(token, organizationSlug)
        );

        return result.ok
            ? { ok: true, tasks: withUnsyncedToday(withRecency(result.value), organizationSlug) }
            : { ok: false, error: result.error };
    });
}
