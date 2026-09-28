import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { WEBAPP_ERROR_CODE, type WebAppError, type WebAppOpenResult } from '@/contracts/webapp';
import { openTaskCreatePage, openTimeEditPage } from '@/main/services/webapp';
import type { Outcome } from '@/main/types/global';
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

async function openWebAppPage<T>(
    schema: z.ZodType<T>,
    payload: unknown,
    getWindow: () => BrowserWindow | null,
    run: (token: string, data: T) => Promise<Outcome<true, WebAppError>>
): Promise<WebAppOpenResult> {
    const parsed = schema.safeParse(payload);

    if (!parsed.success) {
        return { ok: false, error: { code: WEBAPP_ERROR_CODE.FORBIDDEN } };
    }

    const result = await withSession(getWindow, (token) => run(token, parsed.data));

    return result.ok ? { ok: true } : { ok: false, error: result.error };
}

export function registerWebAppHandlers(ipc: IpcMain, getWindow: () => BrowserWindow | null): void {
    ipc.handle('webApp:open-time-edit', (_event, payload: unknown) =>
        openWebAppPage(openTimeEditPayloadSchema, payload, getWindow, (token, data) =>
            openTimeEditPage(token, data.organizationSlug, data.taskId)
        )
    );

    ipc.handle('webApp:open-task-create', (_event, payload: unknown) =>
        openWebAppPage(openTaskCreatePayloadSchema, payload, getWindow, (token, data) =>
            openTaskCreatePage(token, data.organizationSlug)
        )
    );
}
