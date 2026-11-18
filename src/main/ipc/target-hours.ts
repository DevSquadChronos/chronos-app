import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import type { GetDailyGoalResult } from '@/contracts/target-hours';
import { readDailyGoal } from '@/main/services/target-hours';
import { withSession } from './with-session';

const getDailyGoalPayloadSchema = z.object({
    organizationSlug: z
        .string()
        .min(1)
        .max(64)
        .regex(/^[a-z0-9][a-z0-9-]*$/)
});

export function registerTargetHoursHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle(
        'target-hours:get-daily-goal',
        async (_event, payload: unknown): Promise<GetDailyGoalResult> => {
            const parsed = getDailyGoalPayloadSchema.safeParse(payload);

            if (!parsed.success) {
                return { ok: false, error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR } };
            }

            const { organizationSlug } = parsed.data;
            const result = await withSession(getWindow, (token) =>
                readDailyGoal(token, organizationSlug)
            );

            return result.ok
                ? { ok: true, goal: result.value }
                : { ok: false, error: result.error };
        }
    );
}
