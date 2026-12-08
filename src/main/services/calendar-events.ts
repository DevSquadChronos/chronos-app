import { z } from 'zod';
import { CALENDAR_ERROR_CODE } from '@/contracts/calendar';
import type { CalendarError, CalendarErrorCode, CalendarEvent } from '@/contracts/calendar';
import type { WorkspaceTask } from '@/contracts/organizations';
import { buildCalendarWindow } from '@/helpers/periods';
import { CALENDAR_EVENT_ID_PATTERN } from '@/main/constants/calendar';
import { HTTP_STATUS } from '@/main/constants/http-status';
import type { Outcome } from '@/main/types/global';
import { api, organizationPath, toOutcome } from './api';
import { workspaceTaskSchema } from './workspace';

const instantSchema = z.string().refine((value) => !Number.isNaN(Date.parse(value)));

const calendarEventSchema = z
    .object({
        id: z.string().regex(CALENDAR_EVENT_ID_PATTERN),
        name: z.string().min(1),
        starts_at: instantSchema,
        ends_at: instantSchema,
        all_day: z.boolean().catch(false)
    })
    .refine((event) => Date.parse(event.ends_at) > Date.parse(event.starts_at));

const eventsEnvelopeSchema = z.object({ connected: z.boolean(), events: z.unknown() });

export interface CalendarEventsList {
    connected: boolean;
    events: CalendarEvent[];
}

let knownCalendarEventIds = new Set<string>();

export function isKnownCalendarEvent(eventId: string): boolean {
    return knownCalendarEventIds.has(eventId);
}

export function forgetKnownCalendarEvents(): void {
    knownCalendarEventIds = new Set();
}

function toEvents(value: unknown): CalendarEvent[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return value.flatMap((entry) => {
        const parsed = calendarEventSchema.safeParse(entry);

        if (!parsed.success || parsed.data.all_day) {
            return [];
        }

        const { id, name, starts_at: startsAt, ends_at: endsAt } = parsed.data;

        return [{ id, name, startsAt, endsAt }];
    });
}

const LIST_ERROR_CODES: Record<number, CalendarErrorCode> = {
    [HTTP_STATUS.UNAUTHORIZED]: CALENDAR_ERROR_CODE.SESSION_EXPIRED,
    [HTTP_STATUS.SERVICE_UNAVAILABLE]: CALENDAR_ERROR_CODE.NETWORK_ERROR
};

const CREATE_ERROR_CODES: Record<number, CalendarErrorCode> = {
    ...LIST_ERROR_CODES,
    [HTTP_STATUS.FORBIDDEN]: CALENDAR_ERROR_CODE.FORBIDDEN,
    [HTTP_STATUS.NOT_FOUND]: CALENDAR_ERROR_CODE.NOT_FOUND,
    [HTTP_STATUS.CONFLICT]: CALENDAR_ERROR_CODE.NOT_CONNECTED
};

function httpErrorCode(codes: Record<number, CalendarErrorCode>, status: number) {
    return codes[status] ?? CALENDAR_ERROR_CODE.UNKNOWN_ERROR;
}

function failure<T>(code: CalendarErrorCode): Outcome<T, CalendarError> {
    console.error('[calendar]', 'list failed', code);

    return { ok: false, error: { code } };
}

export async function listCalendarEvents(
    token: string
): Promise<Outcome<CalendarEventsList, CalendarError>> {
    const query = new URLSearchParams({ ...buildCalendarWindow() });
    const result = await api.get<unknown>(`/api/calendar/events?${query}`, { token });

    if (result.kind === 'network-error') {
        return failure(CALENDAR_ERROR_CODE.NETWORK_ERROR);
    }

    if (result.kind === 'http-error') {
        return failure(httpErrorCode(LIST_ERROR_CODES, result.status));
    }

    const envelope = eventsEnvelopeSchema.safeParse(result.data);

    if (!envelope.success) {
        return failure(CALENDAR_ERROR_CODE.UNKNOWN_ERROR);
    }

    const { connected } = envelope.data;
    const events = connected ? toEvents(envelope.data.events) : [];

    knownCalendarEventIds = new Set(events.map((event) => event.id));

    return { ok: true, value: { connected, events } };
}

export async function createEventTask(
    token: string,
    organizationSlug: string,
    eventId: string
): Promise<Outcome<WorkspaceTask, CalendarError>> {
    const path = organizationPath(
        organizationSlug,
        `/calendar/events/${encodeURIComponent(eventId)}/task`
    );
    const result = await api.post<unknown>(path, { token });

    const outcome = toOutcome(result, {
        // Built here, not at module load: ipc/auth imports this module wherever workspace is mocked.
        value: (data) => z.object({ task: workspaceTaskSchema }).safeParse(data),
        networkError: CALENDAR_ERROR_CODE.NETWORK_ERROR,
        httpError: (status) => httpErrorCode(CREATE_ERROR_CODES, status)
    });

    if (!outcome.ok) {
        return outcome;
    }

    return outcome.value.success
        ? { ok: true, value: outcome.value.data.task }
        : { ok: false, error: { code: CALENDAR_ERROR_CODE.UNKNOWN_ERROR } };
}
