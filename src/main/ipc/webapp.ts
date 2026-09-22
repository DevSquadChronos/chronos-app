import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { WEBAPP_ERROR_CODE, type WebAppOpenResult } from '../../contracts/webapp';
import { openTaskCreatePage, openTimeEditPage } from '../services/webapp';
import { withSession } from './with-session';

const organizationSlugSchema = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-]*$/);

const openTimeEditPayloadSchema = z.object({
    organizationSlug: organizationSlugSchema,
    taskId: z.number().int().positive()
});

const openTaskCreatePayloadSchema = z.object({
    organizationSlug: organizationSlugSchema
});

export function registerWebAppHandlers(ipc: IpcMain, getWindow: () => BrowserWindow | null): void {
    ipc.handle(
        'webApp:open-time-edit',
        async (_event, payload: unknown): Promise<WebAppOpenResult> => {
            const parsed = openTimeEditPayloadSchema.safeParse(payload);

            if (!parsed.success) {
                return { ok: false, error: { code: WEBAPP_ERROR_CODE.FORBIDDEN } };
            }

            const { organizationSlug, taskId } = parsed.data;
            const result = await withSession(getWindow, (token) =>
                openTimeEditPage(token, organizationSlug, taskId)
            );

            return result.ok ? { ok: true } : { ok: false, error: result.error };
        }
    );

    ipc.handle(
        'webApp:open-task-create',
        async (_event, payload: unknown): Promise<WebAppOpenResult> => {
            const parsed = openTaskCreatePayloadSchema.safeParse(payload);

            if (!parsed.success) {
                return { ok: false, error: { code: WEBAPP_ERROR_CODE.FORBIDDEN } };
            }

            const { organizationSlug } = parsed.data;
            const result = await withSession(getWindow, (token) =>
                openTaskCreatePage(token, organizationSlug)
            );

            return result.ok ? { ok: true } : { ok: false, error: result.error };
        }
    );
}
