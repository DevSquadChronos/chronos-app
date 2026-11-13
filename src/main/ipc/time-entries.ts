import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { openProjectPage, readTimeEntries } from '@/main/services/time-entries';
import {
    forgetAwaitingRecord,
    getTracking,
    listAwaitingRecordToday,
    listClosedUnsyncedToday
} from '@/main/services/tracking';
import { localTimelineEntries, mergeTimelineEntries } from '@/main/services/tracking/timeline';
import { readSession } from '@/main/services/storage';
import { withSession } from './with-session';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import { startOfDay } from '@/helpers/periods';
import type { AwaitingRecordSession, TrackingSession } from '@/main/types/models';
import type { TimelineEntry, ListTimeEntriesResult } from '@/contracts/time-entries';
import { TrustedDate } from '@/main/services/clock';

const organizationSlugSchema = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-]*$/);

const listTimeEntriesPayloadSchema = z.object({ organizationSlug: organizationSlugSchema });

const openProjectPayloadSchema = z.object({
    organizationSlug: organizationSlugSchema,
    projectId: z.number().int().positive()
});

function localEntriesToday(organizationSlug: string): TimelineEntry[] {
    const stored = readSession();

    if (!stored) return [];

    let closed: (TrackingSession | AwaitingRecordSession)[] = [];

    try {
        closed = [
            ...listClosedUnsyncedToday(stored.userId, organizationSlug),
            ...listAwaitingRecordToday(stored.userId, organizationSlug)
        ];
    } catch {}

    const live = getTracking();

    return localTimelineEntries({
        closed,
        live: live && live.organizationSlug === organizationSlug ? live : null,
        dayStart: startOfDay(new TrustedDate()).getTime()
    });
}

export function registerTimeEntriesHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle(
        'time-entries:list',
        async (_event, payload: unknown): Promise<ListTimeEntriesResult> => {
            const parsed = listTimeEntriesPayloadSchema.safeParse(payload);

            if (!parsed.success) {
                return { ok: false, error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR } };
            }

            const { organizationSlug } = parsed.data;
            const local = localEntriesToday(organizationSlug);
            const result = await withSession(getWindow, (token) =>
                readTimeEntries(token, organizationSlug)
            );

            if (result.ok) {
                const { entries, recordedSessionIds } = mergeTimelineEntries({
                    server: result.value,
                    local
                });

                forgetAwaitingRecord(recordedSessionIds);

                return { ok: true, entries };
            }

            if (result.error.code === TASKS_ERROR_CODE.NETWORK_ERROR) {
                return { ok: true, entries: mergeTimelineEntries({ server: [], local }).entries };
            }

            return { ok: false, error: result.error };
        }
    );

    ipc.handle('time-entries:open-project', async (_event, payload: unknown): Promise<void> => {
        const parsed = openProjectPayloadSchema.safeParse(payload);

        if (!parsed.success) return;

        await openProjectPage(parsed.data.organizationSlug, parsed.data.projectId);
    });
}
