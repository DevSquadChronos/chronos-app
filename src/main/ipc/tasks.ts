import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { listOrganizationTasks } from '../services/workspace';
import { getLastTrackedAtByTaskId } from '../services/recent-tracked-tasks';
import { withSession } from './with-session';
import {
    TASKS_ERROR_CODE,
    type ListTasksResult,
    type WorkspaceTask,
    type WorkspaceTaskWithRecency
} from '../../contracts/organizations';

function withRecency(tasks: WorkspaceTask[]): WorkspaceTaskWithRecency[] {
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
            ? { ok: true, tasks: withRecency(result.value) }
            : { ok: false, error: result.error };
    });
}
