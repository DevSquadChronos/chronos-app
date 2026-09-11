import { z } from 'zod';
import type { Outcome } from '../../types/global';
import type { TrackingSession } from '../../types/models';
import {
    TRACKING_ERROR_CODE,
    type TrackingError,
    type TrackingErrorCode,
    type TrackingStatus
} from '../../../contracts/tracking';
import { HTTP_STATUS } from '../../constants/http-status';
import { api } from '../api';

const REJECTING_STATUSES: readonly number[] = [
    HTTP_STATUS.FORBIDDEN,
    HTTP_STATUS.NOT_FOUND,
    HTTP_STATUS.UNPROCESSABLE_ENTITY
];

const sessionResponseSchema = z.object({
    session: z.object({
        time_entry_id: z.number().int().positive().nullable()
    })
});

function timeEntryIdOf(data: unknown): number | null {
    const parsed = sessionResponseSchema.safeParse(data);

    return parsed.success ? parsed.data.session.time_entry_id : null;
}

function errorCode(status: number): TrackingErrorCode {
    if (status === HTTP_STATUS.UNAUTHORIZED) return TRACKING_ERROR_CODE.SESSION_EXPIRED;
    if (REJECTING_STATUSES.includes(status)) return TRACKING_ERROR_CODE.SESSION_REJECTED;

    return TRACKING_ERROR_CODE.UNKNOWN_ERROR;
}

interface UpsertPayload {
    client_session_id: string;
    task_id: number;
    started_at: string;
    status: TrackingStatus;
    periods: { started_at: string; ended_at: string | null }[];
}

function toUpsertPayload(tracking: TrackingSession): UpsertPayload {
    return {
        client_session_id: tracking.clientSessionId,
        task_id: tracking.taskId,
        started_at: tracking.startedAt,
        status: tracking.status,
        periods: tracking.periods.map((period) => ({
            started_at: period.startedAt,
            ended_at: period.endedAt
        }))
    };
}

export async function upsertTrackingSession(
    token: string,
    tracking: TrackingSession
): Promise<Outcome<number | null, TrackingError>> {
    const path = `/api/organizations/${encodeURIComponent(tracking.organizationSlug)}/tracking/sessions`;

    const result = await api.post<unknown>(path, { token, body: toUpsertPayload(tracking) });

    switch (result.kind) {
        case 'success':
            return { ok: true, value: timeEntryIdOf(result.data) };
        case 'network-error':
            return { ok: false, error: { code: TRACKING_ERROR_CODE.UNKNOWN_ERROR } };
        case 'http-error':
            return { ok: false, error: { code: errorCode(result.status) } };
    }
}
