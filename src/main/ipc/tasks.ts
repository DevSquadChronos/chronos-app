import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { listOrganizationTasks } from '@/main/services/workspace';
import { getLastTrackedAtByTaskId } from '@/main/services/recent-tracked-tasks';
import { withSession } from './with-session';
import { organizationSlugSchema } from './schemas';
import { IPC_CHANNELS } from '@/contracts/channels';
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

const listTasksPayloadSchema = z.object({
    organizationSlug: organizationSlugSchema
});

export function registerTaskHandlers(ipc: IpcMain, getWindow: () => BrowserWindow | null): void {
    ipc.handle(
        IPC_CHANNELS.tasks.list,
        async (_event, payload: unknown): Promise<ListTasksResult> => {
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
        }
    );
}
