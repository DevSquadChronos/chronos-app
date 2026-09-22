import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { readTimeSummary } from '../services/time-summary';
import { withSession } from './with-session';
import { TASKS_ERROR_CODE } from '../../contracts/organizations';
import type { GetTimeSummaryResult } from '../../contracts/time-summary';

const getTimeSummaryPayloadSchema = z.object({
    organizationSlug: z
        .string()
        .min(1)
        .max(64)
        .regex(/^[a-z0-9][a-z0-9-]*$/)
});

export function registerTimeSummaryHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle(
        'time-summary:get',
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
