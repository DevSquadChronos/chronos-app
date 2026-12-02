import type { BrowserWindow, IpcMain, IpcMainInvokeEvent } from 'electron';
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

function isMainWindow(event: IpcMainInvokeEvent, getWindow: () => BrowserWindow | null): boolean {
    const win = getWindow();

    return win !== null && !win.isDestroyed() && event.sender === win.webContents;
}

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

    applyEffectiveTimezone(result.value.custom);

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
    ipc.handle('timezone:get-effective', (event): string | null =>
        isMainWindow(event, getWindow) ? getEffectiveTimezone() : null
    );

    ipc.handle('timezone:get-state', async (event, payload: unknown): Promise<TimezoneResult> => {
        if (!isMainWindow(event, getWindow)) {
            return FORBIDDEN;
        }

        const parsed = getStatePayloadSchema.safeParse(payload);

        if (!parsed.success) {
            return UNKNOWN_ERROR;
        }

        const { organizationSlug } = parsed.data;

        return run(getWindow, organizationSlug, (token) =>
            readTimezoneState(token, organizationSlug)
        );
    });

    ipc.handle('timezone:set', async (event, payload: unknown): Promise<TimezoneResult> => {
        if (!isMainWindow(event, getWindow)) {
            return FORBIDDEN;
        }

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
