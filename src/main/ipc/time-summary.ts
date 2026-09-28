import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { readTimeSummary } from '@/main/services/time-summary';
import { withSession } from './with-session';
import { organizationSlugSchema } from './schemas';
import { IPC_CHANNELS } from '@/contracts/channels';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import type { GetTimeSummaryResult } from '@/contracts/time-summary';

const getTimeSummaryPayloadSchema = z.object({ organizationSlug: organizationSlugSchema });

export function registerTimeSummaryHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle(
        IPC_CHANNELS.timeSummary.get,
        async (_event, payload: unknown): Promise<GetTimeSummaryResult> => {
            const parsed = getTimeSummaryPayloadSchema.safeParse(payload);

            if (!parsed.success) {
                return { ok: false, error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR } };
            }

            const { organizationSlug } = parsed.data;
            const result = await withSession(getWindow, (token) =>
                readTimeSummary(token, organizationSlug)
            );

            return result.ok
                ? { ok: true, summary: result.value }
                : { ok: false, error: result.error };
        }
    );
}
