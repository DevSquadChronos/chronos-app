import { BASE_ERROR_CODE } from './errors';
import type { BaseError } from './errors';
import type { WorkspaceTask } from './organizations';

export interface CalendarEvent {
    id: string;
    name: string;
    startsAt: string;
    endsAt: string;
}

export const CALENDAR_ERROR_CODE = {
    ...BASE_ERROR_CODE,
    FORBIDDEN: 'forbidden',
    NOT_FOUND: 'not_found',
    NOT_CONNECTED: 'not_connected'
} as const;

export type CalendarErrorCode = (typeof CALENDAR_ERROR_CODE)[keyof typeof CALENDAR_ERROR_CODE];

export type CalendarError = BaseError<CalendarErrorCode>;

export type ListCalendarEventsResult =
    { ok: true; connected: boolean; events: CalendarEvent[] } | { ok: false; error: CalendarError };

export type CreateEventTaskResult =
    { ok: true; task: WorkspaceTask } | { ok: false; error: CalendarError };
