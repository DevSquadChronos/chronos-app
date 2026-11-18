import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { CALENDAR_ERROR_CODE } from '@/contracts/calendar';
import type { CreateEventTaskResult, ListCalendarEventsResult } from '@/contracts/calendar';
import { CALENDAR_EVENT_ID_PATTERN } from '@/main/constants/calendar';
import {
    createEventTask,
    isKnownCalendarEvent,
    listCalendarEvents
} from '@/main/services/calendar-events';
import { isKnownOrganization } from '@/main/services/workspace';
import { withSession } from './with-session';

const createEventTaskPayloadSchema = z
    .object({
        organizationSlug: z
            .string()
            .min(1)
            .max(64)
            .regex(/^[a-z0-9][a-z0-9-]*$/),
        eventId: z.string().regex(CALENDAR_EVENT_ID_PATTERN)
    })
    .strict();

export function registerCalendarHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle('calendar:list-events', async (): Promise<ListCalendarEventsResult> => {
        try {
            const result = await withSession(getWindow, listCalendarEvents);

            return result.ok ? { ok: true, ...result.value } : { ok: false, error: result.error };
        } catch (error) {
            console.error('[calendar:list-events]', 'failed', error);

            return { ok: false, error: { code: CALENDAR_ERROR_CODE.UNKNOWN_ERROR } };
        }
    });

    ipc.handle(
        'calendar:create-event-task',
        async (_event, payload: unknown): Promise<CreateEventTaskResult> => {
            const parsed = createEventTaskPayloadSchema.safeParse(payload);

            if (
                !parsed.success ||
                !isKnownOrganization(parsed.data.organizationSlug) ||
                !isKnownCalendarEvent(parsed.data.eventId)
            ) {
                return { ok: false, error: { code: CALENDAR_ERROR_CODE.FORBIDDEN } };
            }

            const { organizationSlug, eventId } = parsed.data;

            try {
                const result = await withSession(getWindow, (token) =>
                    createEventTask(token, organizationSlug, eventId)
                );

                return result.ok
                    ? { ok: true, task: result.value }
                    : { ok: false, error: result.error };
            } catch (error) {
                console.error('[calendar:create-event-task]', 'failed', error);

                return { ok: false, error: { code: CALENDAR_ERROR_CODE.UNKNOWN_ERROR } };
            }
        }
    );
}
