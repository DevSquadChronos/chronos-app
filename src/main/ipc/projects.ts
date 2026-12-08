import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import type { ListProjectsResult } from '@/contracts/organizations';
import { listCreatableProjects } from '@/main/services/new-task';
import { isKnownOrganization } from '@/main/services/workspace';
import { withSession } from './with-session';

const listProjectsPayloadSchema = z
    .object({
        organizationSlug: z
            .string()
            .min(1)
            .max(64)
            .regex(/^[a-z0-9][a-z0-9-]*$/)
    })
    .strict();

export function registerProjectHandlers(ipc: IpcMain, getWindow: () => BrowserWindow | null): void {
    ipc.handle('projects:list', async (_event, payload: unknown): Promise<ListProjectsResult> => {
        const parsed = listProjectsPayloadSchema.safeParse(payload);

        if (!parsed.success) {
            return { ok: false, error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR } };
        }

        const { organizationSlug } = parsed.data;

        if (!isKnownOrganization(organizationSlug)) {
            return { ok: false, error: { code: TASKS_ERROR_CODE.FORBIDDEN } };
        }

        try {
            const result = await withSession(getWindow, (token) =>
                listCreatableProjects(token, organizationSlug)
            );

            return result.ok
                ? { ok: true, projects: result.value }
                : { ok: false, error: result.error };
        } catch (error) {
            console.error('[projects:list]', 'failed', error);

            return { ok: false, error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR } };
        }
    });
}
