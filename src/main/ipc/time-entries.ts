import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { openProjectPage, readTimeEntries } from '@/main/services/time-entries';
import { withSession } from './with-session';
import { organizationSlugSchema } from './schemas';
import { IPC_CHANNELS } from '@/contracts/channels';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import type { ListTimeEntriesResult } from '@/contracts/time-entries';

const listTimeEntriesPayloadSchema = z.object({ organizationSlug: organizationSlugSchema });

const openProjectPayloadSchema = z.object({
    organizationSlug: organizationSlugSchema,
    projectId: z.number().int().positive()
});

export function registerTimeEntriesHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle(
        IPC_CHANNELS.timeEntries.list,
        async (_event, payload: unknown): Promise<ListTimeEntriesResult> => {
            const parsed = listTimeEntriesPayloadSchema.safeParse(payload);

            if (!parsed.success) {
                return { ok: false, error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR } };
            }

            const { organizationSlug } = parsed.data;
            const result = await withSession(getWindow, (token) =>
                readTimeEntries(token, organizationSlug)
            );

            return result.ok
                ? { ok: true, entries: result.value }
                : { ok: false, error: result.error };
        }
    );

    ipc.handle(
        IPC_CHANNELS.timeEntries.openProject,
        async (_event, payload: unknown): Promise<void> => {
            const parsed = openProjectPayloadSchema.safeParse(payload);

            if (!parsed.success) return;

            await openProjectPage(parsed.data.organizationSlug, parsed.data.projectId);
        }
    );
}
