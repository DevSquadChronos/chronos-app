import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { listOrganizationTasks } from '../services/workspace';
import { withSession } from './with-session';
import { TASKS_ERROR_CODE, type ListTasksResult } from '../../contracts/organizations';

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

        return result.ok ? { ok: true, tasks: result.value } : { ok: false, error: result.error };
    });
}
