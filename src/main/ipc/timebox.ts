import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { TIMEBOX_ERROR_CODE } from '@/contracts/timebox';
import type { RemoveTimeboxResult, SaveTimeboxResult } from '@/contracts/timebox';
import { applyRemovedTimebox, applySavedTimebox } from '@/main/services/timebox';
import { createTimebox, removeTimebox, updateTimebox } from '@/main/services/timebox/api';
import { isKnownOrganization } from '@/main/services/workspace';
import { withSession } from './with-session';

const MAX_TODAY_LIMIT_SECONDS = 86_400;
const MAX_ALL_TIME_LIMIT_SECONDS = 3_600_000;

const organizationSlugSchema = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-]*$/);

const taskIdSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

const savePayloadSchema = z
    .object({
        organizationSlug: organizationSlugSchema,
        taskId: taskIdSchema,
        limitSeconds: z.number().int().min(60).multipleOf(60),
        counts: z.enum(['today', 'all_time']),
        onLimit: z.enum(['notify', 'notify_and_pause']),
        warnBeforeLimit: z.boolean()
    })
    .strict()
    .refine(
        ({ counts, limitSeconds }) =>
            limitSeconds <=
            (counts === 'today' ? MAX_TODAY_LIMIT_SECONDS : MAX_ALL_TIME_LIMIT_SECONDS)
    );

const removePayloadSchema = z
    .object({ organizationSlug: organizationSlugSchema, taskId: taskIdSchema })
    .strict();

export function registerTimeboxHandlers(ipc: IpcMain, getWindow: () => BrowserWindow | null): void {
    const handleSave =
        (channel: string, save: typeof createTimebox) =>
        async (_event: unknown, payload: unknown): Promise<SaveTimeboxResult> => {
            const parsed = savePayloadSchema.safeParse(payload);

            if (!parsed.success) {
                return { ok: false, error: { code: TIMEBOX_ERROR_CODE.UNKNOWN_ERROR } };
            }

            const { organizationSlug, taskId, ...draft } = parsed.data;

            if (!isKnownOrganization(organizationSlug)) {
                return { ok: false, error: { code: TIMEBOX_ERROR_CODE.FORBIDDEN } };
            }

            try {
                const result = await withSession(getWindow, (token) =>
                    save(token, organizationSlug, taskId, draft)
                );

                if (!result.ok) {
                    return { ok: false, error: result.error };
                }

                applySavedTimebox(organizationSlug, result.value);

                return { ok: true, timebox: result.value };
            } catch (error) {
                console.error(`[${channel}]`, 'failed', error);

                return { ok: false, error: { code: TIMEBOX_ERROR_CODE.UNKNOWN_ERROR } };
            }
        };

    ipc.handle('timebox:create', handleSave('timebox:create', createTimebox));
    ipc.handle('timebox:update', handleSave('timebox:update', updateTimebox));

    ipc.handle('timebox:remove', async (_event, payload: unknown): Promise<RemoveTimeboxResult> => {
        const parsed = removePayloadSchema.safeParse(payload);

        if (!parsed.success) {
            return { ok: false, error: { code: TIMEBOX_ERROR_CODE.UNKNOWN_ERROR } };
        }

        const { organizationSlug, taskId } = parsed.data;

        if (!isKnownOrganization(organizationSlug)) {
            return { ok: false, error: { code: TIMEBOX_ERROR_CODE.FORBIDDEN } };
        }

        try {
            const result = await withSession(getWindow, (token) =>
                removeTimebox(token, organizationSlug, taskId)
            );

            if (!result.ok) {
                return { ok: false, error: result.error };
            }

            applyRemovedTimebox(organizationSlug, taskId);

            return { ok: true, taskId };
        } catch (error) {
            console.error('[timebox:remove]', 'failed', error);

            return { ok: false, error: { code: TIMEBOX_ERROR_CODE.UNKNOWN_ERROR } };
        }
    });
}
