import { z } from 'zod';
import { TASKS_ERROR_CODE, type TasksError } from '@/contracts/organizations';
import type { TimelineEntry } from '@/contracts/time-entries';
import type { Outcome } from '@/main/types/global';
import type { TimeEntryWrite, TimeEntryWriteError } from '@/main/types/time-entries';
import { HTTP_STATUS } from '@/main/constants/http-status';
import { TIME_SUMMARY_PERIOD, buildPeriodWindows, type PeriodWindow } from '@/helpers/periods';
import { shell } from 'electron';
import { api, apiBaseUrl, organizationPath, toOutcome } from './api';
import { httpErrorCode } from './workspace';

const instantSchema = z.string().refine((value) => !Number.isNaN(Date.parse(value)));

const entrySchema = z.object({
    id: z.number().int().positive(),
    started_at: instantSchema,
    ended_at: instantSchema.nullable().catch(null),
    tracked_seconds: z.number().int().min(0).catch(0),
    project: z.object({ id: z.number().int().positive(), name: z.string().min(1) }),
    task: z.object({ id: z.number().int().positive(), title: z.string() }).nullable().catch(null),
    version: z.string().min(1).max(64).optional().catch(undefined)
});

const MAX_FIELD_MESSAGE_LENGTH = 300;

const writtenEntryEnvelopeSchema = z.object({ entry: z.unknown() });

const validationErrorsSchema = z
    .object({ errors: z.record(z.string(), z.array(z.unknown())) })
    .catch({ errors: {} });

const entriesEnvelopeSchema = z
    .object({ entries: z.array(z.unknown()).catch([]) })
    .catch({ entries: [] });

function toEntry(data: unknown): TimelineEntry | null {
    const parsed = entrySchema.safeParse(data);

    if (!parsed.success) return null;

    return {
        id: parsed.data.id,
        startedAt: parsed.data.started_at,
        endedAt: parsed.data.ended_at,
        trackedSeconds: parsed.data.tracked_seconds,
        project: parsed.data.project,
        task: parsed.data.task,
        clientSessionId: null,
        ...(parsed.data.version ? { version: parsed.data.version } : {})
    };
}

function toEntries(data: unknown): TimelineEntry[] {
    const { entries } = entriesEnvelopeSchema.parse(data);

    return entries.flatMap((entry) => {
        const parsed = toEntry(entry);

        return parsed ? [parsed] : [];
    });
}

function toFieldErrors(data: unknown): Record<string, string> {
    const { errors } = validationErrorsSchema.parse(data);
    const fields: Record<string, string> = {};

    for (const [key, messages] of Object.entries(errors)) {
        const message = messages[0];

        if (typeof message === 'string') fields[key] = message.slice(0, MAX_FIELD_MESSAGE_LENGTH);
    }

    return fields;
}

function toBody(write: TimeEntryWrite): Record<string, unknown> {
    return {
        date: write.date,
        started_at: write.startedAt,
        ended_at: write.endedAt,
        project_id: write.projectId,
        task_id: write.taskId,
        reason: write.reason,
        overwrite: write.overwrite,
        ...(write.version ? { version: write.version } : {})
    };
}

const unknownOrganizationSchema = z.object({ message: z.literal('') });

function isUnknownOrganization(data: unknown): boolean {
    return unknownOrganizationSchema.safeParse(data).success;
}

async function writeTimeEntry(
    method: 'post' | 'put',
    path: string,
    token: string,
    write: TimeEntryWrite,
    timeoutMs?: number
): Promise<Outcome<TimelineEntry, TimeEntryWriteError>> {
    const result = await api[method]<unknown>(path, {
        token,
        body: toBody(write),
        ...(timeoutMs ? { timeoutMs } : {})
    });

    if (result.kind === 'network-error') {
        return {
            ok: false,
            error: { code: result.timedOut ? 'timed_out' : TASKS_ERROR_CODE.NETWORK_ERROR }
        };
    }

    if (result.kind === 'http-error') {
        if (result.status === HTTP_STATUS.UNPROCESSABLE_ENTITY) {
            return {
                ok: false,
                error: { code: 'validation_failed', fields: toFieldErrors(result.data) }
            };
        }

        if (result.status >= 200 && result.status < 300) {
            return { ok: false, error: { code: 'timed_out' } };
        }

        if (
            method === 'post' &&
            result.status === HTTP_STATUS.NOT_FOUND &&
            isUnknownOrganization(result.data)
        ) {
            return { ok: false, error: { code: 'organization_missing' } };
        }

        if (
            result.status === HTTP_STATUS.METHOD_NOT_ALLOWED ||
            (method === 'post' && result.status === HTTP_STATUS.NOT_FOUND)
        ) {
            return { ok: false, error: { code: 'unsupported' } };
        }

        if (result.status === HTTP_STATUS.NOT_FOUND) {
            return { ok: false, error: { code: 'not_found' } };
        }

        return { ok: false, error: { code: httpErrorCode(result.status) } };
    }

    const envelope = writtenEntryEnvelopeSchema.safeParse(result.data);
    const entry = envelope.success ? toEntry(envelope.data.entry) : null;

    return entry ? { ok: true, value: entry } : { ok: false, error: { code: 'timed_out' } };
}

export function createTimeEntry(
    token: string,
    organizationSlug: string,
    write: TimeEntryWrite,
    timeoutMs?: number
): Promise<Outcome<TimelineEntry, TimeEntryWriteError>> {
    return writeTimeEntry(
        'post',
        organizationPath(organizationSlug, '/time-entries'),
        token,
        write,
        timeoutMs
    );
}

export function updateTimeEntry(
    token: string,
    organizationSlug: string,
    entryId: number,
    write: TimeEntryWrite,
    timeoutMs?: number
): Promise<Outcome<TimelineEntry, TimeEntryWriteError>> {
    return writeTimeEntry(
        'put',
        organizationPath(organizationSlug, `/time-entries/${entryId}`),
        token,
        write,
        timeoutMs
    );
}

export async function readTimeEntries(
    token: string,
    organizationSlug: string,
    window: PeriodWindow = buildPeriodWindows()[TIME_SUMMARY_PERIOD.TODAY],
    timeoutMs?: number
): Promise<Outcome<TimelineEntry[], TasksError>> {
    const { from, to } = window;
    const query = new URLSearchParams({ from, to });

    const result = await api.get<unknown>(
        `${organizationPath(organizationSlug, '/time-entries')}?${query.toString()}`,
        { token, ...(timeoutMs ? { timeoutMs } : {}) }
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
