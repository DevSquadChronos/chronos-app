import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { openProjectPage, readTimeEntries } from '@/main/services/time-entries';
import { getTracking, listClosedUnsyncedToday } from '@/main/services/tracking';
import { readSession } from '@/main/services/storage';
import { withSession } from './with-session';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import { TRACKING_SYNC_STATE } from '@/contracts/tracking';
import type { RunningPeriod, TrackingSession } from '@/main/types/models';
import type { TimelineEntry, ListTimeEntriesResult } from '@/contracts/time-entries';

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

    const entries: TimelineEntry[] = [];
    let syntheticId = -1;

    function pushPeriods(
        session: Pick<TrackingSession, 'taskId' | 'taskTitle' | 'projectName'>,
        periods: RunningPeriod[]
    ): void {
        for (const period of periods) {
            entries.push({
                id: syntheticId--,
                startedAt: period.startedAt,
                endedAt: period.endedAt,
                trackedSeconds:
                    period.endedAt === null
                        ? 0
                        : Math.round(
                              (Date.parse(period.endedAt) - Date.parse(period.startedAt)) / 1000
                          ),
                project: { id: null, name: session.projectName },
                task: { id: session.taskId, title: session.taskTitle }
            });
        }
    }

    try {
        for (const session of listClosedUnsyncedToday(stored.userId, organizationSlug)) {
            pushPeriods(
                session,
                session.periods.filter((period) => period.endedAt !== null)
            );
        }
    } catch {
        return [];
    }

    const live = getTracking();

    if (
        live &&
        live.organizationSlug === organizationSlug &&
        live.syncState !== TRACKING_SYNC_STATE.SYNCED
    ) {
        pushPeriods(live, live.periods);
    }

    return entries;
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
                const entries = [...result.value, ...local].sort(
                    (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)
                );

                return { ok: true, entries };
            }

            if (result.error.code === TASKS_ERROR_CODE.NETWORK_ERROR) {
                return { ok: true, entries: local };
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
