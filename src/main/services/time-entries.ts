import { z } from 'zod';
import { TASKS_ERROR_CODE, type TasksError } from '@/contracts/organizations';
import type { TimelineEntry } from '@/contracts/time-entries';
import type { Outcome } from '@/main/types/global';
import { TIME_SUMMARY_PERIOD, buildPeriodWindows, type PeriodWindow } from '@/helpers/periods';
import { shell } from 'electron';
import { api, apiBaseUrl, organizationPath, toOutcome } from './api';
import { httpErrorCode } from './workspace';
import { TrustedDate } from '@/main/services/clock';

const instantSchema = z.string().refine((value) => !Number.isNaN(Date.parse(value)));

const entrySchema = z.object({
    id: z.number().int().positive(),
    started_at: instantSchema,
    ended_at: instantSchema.nullable().catch(null),
    tracked_seconds: z.number().int().min(0).catch(0),
    project: z.object({ id: z.number().int().positive(), name: z.string().min(1) }),
    task: z.object({ id: z.number().int().positive(), title: z.string() }).nullable().catch(null)
});

const entriesEnvelopeSchema = z
    .object({ entries: z.array(z.unknown()).catch([]) })
    .catch({ entries: [] });

function toEntries(data: unknown): TimelineEntry[] {
    const { entries } = entriesEnvelopeSchema.parse(data);

    return entries.flatMap((entry) => {
        const parsed = entrySchema.safeParse(entry);

        if (!parsed.success) return [];

        return [
            {
                id: parsed.data.id,
                startedAt: parsed.data.started_at,
                endedAt: parsed.data.ended_at,
                trackedSeconds: parsed.data.tracked_seconds,
                project: parsed.data.project,
                task: parsed.data.task,
                clientSessionId: null
            }
        ];
    });
}

export async function readTimeEntries(
    token: string,
    organizationSlug: string,
    window: PeriodWindow = buildPeriodWindows(new TrustedDate())[TIME_SUMMARY_PERIOD.TODAY]
): Promise<Outcome<TimelineEntry[], TasksError>> {
    const { from, to } = window;
    const query = new URLSearchParams({ from, to });

    const result = await api.get<unknown>(
        `${organizationPath(organizationSlug, '/time-entries')}?${query.toString()}`,
        { token }
    );

    return toOutcome(result, {
        value: toEntries,
        networkError: TASKS_ERROR_CODE.NETWORK_ERROR,
        httpError: httpErrorCode
    });
}

export async function openProjectPage(organizationSlug: string, projectId: number): Promise<void> {
    await shell.openExternal(
        `${apiBaseUrl()}/${encodeURIComponent(organizationSlug)}/projects/${projectId}`
    );
}
