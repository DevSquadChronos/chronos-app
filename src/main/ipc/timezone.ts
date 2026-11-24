import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { TIMEZONE_ERROR_CODE } from '@/contracts/timezone';
import type { TimezoneResult } from '@/contracts/timezone';
import { applyEffectiveTimezone, getEffectiveTimezone } from '@/main/services/effective-timezone';
import { readTimezoneState, saveTimezone } from '@/main/services/timezone';
import { isKnownOrganization } from '@/main/services/workspace';
import { withSession } from './with-session';

const organizationSlugSchema = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-]*$/);

const getStatePayloadSchema = z.object({ organizationSlug: organizationSlugSchema });

const setPayloadSchema = z.object({
    organizationSlug: organizationSlugSchema,
    timezone: z
        .string()
        .min(1)
        .max(64)
        .regex(/^[A-Za-z0-9_+\-/]+$/)
        .nullable()
});

const UNKNOWN_ERROR: TimezoneResult = {
    ok: false,
    error: { code: TIMEZONE_ERROR_CODE.UNKNOWN_ERROR }
};

const FORBIDDEN: TimezoneResult = { ok: false, error: { code: TIMEZONE_ERROR_CODE.FORBIDDEN } };

async function run(
    getWindow: () => BrowserWindow | null,
    organizationSlug: string,
    request: (token: string) => ReturnType<typeof readTimezoneState>
): Promise<TimezoneResult> {
    if (!isKnownOrganization(organizationSlug)) {
        return FORBIDDEN;
    }

    const result = await withSession(getWindow, request);

    if (!result.ok) {
        return { ok: false, error: result.error };
    }

    applyEffectiveTimezone(result.value.effective);

    return { ok: true, state: result.value };
}

export async function refreshEffectiveTimezone(
    getWindow: () => BrowserWindow | null,
    organizationSlug: string
): Promise<void> {
    await run(getWindow, organizationSlug, (token) => readTimezoneState(token, organizationSlug));
}

export function registerTimezoneHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle('timezone:get-effective', (): string | null => getEffectiveTimezone());

    ipc.handle('timezone:get-state', async (_event, payload: unknown): Promise<TimezoneResult> => {
        const parsed = getStatePayloadSchema.safeParse(payload);

        if (!parsed.success) {
            return UNKNOWN_ERROR;
        }

        const { organizationSlug } = parsed.data;

        return run(getWindow, organizationSlug, (token) =>
            readTimezoneState(token, organizationSlug)
        );
    });

    ipc.handle('timezone:set', async (_event, payload: unknown): Promise<TimezoneResult> => {
        const parsed = setPayloadSchema.safeParse(payload);

        if (!parsed.success) {
            return UNKNOWN_ERROR;
        }

        const { organizationSlug, timezone } = parsed.data;

        return run(getWindow, organizationSlug, (token) =>
            saveTimezone(token, organizationSlug, timezone)
        );
    });
}
