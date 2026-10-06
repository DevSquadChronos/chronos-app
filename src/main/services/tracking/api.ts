import { z } from 'zod';
import type { Outcome } from '@/main/types/global';
import type { TrackingSession } from '@/main/types/models';
import {
    TRACKING_ERROR_CODE,
    type TrackingError,
    type TrackingErrorCode,
    type TrackingStatus
} from '@/contracts/tracking';
import { SYNC_FAILURE_KIND, type SyncFailureKind } from '@/contracts/sync';
import { classifyHttpFailure } from '@/main/constants/http-status';
import { api, organizationPath, toOutcome } from '@/main/services/api';

const sessionResponseSchema = z.object({
    session: z.object({
        time_entry_id: z.number().int().positive().nullable()
    })
});

function timeEntryIdOf(data: unknown): number | null {
    const parsed = sessionResponseSchema.safeParse(data);

    return parsed.success ? parsed.data.session.time_entry_id : null;
}

const ERROR_CODE_BY_FAILURE: Record<SyncFailureKind, TrackingErrorCode> = {
    [SYNC_FAILURE_KIND.ACCOUNT]: TRACKING_ERROR_CODE.SESSION_EXPIRED,
    [SYNC_FAILURE_KIND.REJECTED]: TRACKING_ERROR_CODE.SESSION_REJECTED,
    [SYNC_FAILURE_KIND.RETRYABLE]: TRACKING_ERROR_CODE.UNKNOWN_ERROR
};

function errorCode(status: number): TrackingErrorCode {
    return ERROR_CODE_BY_FAILURE[classifyHttpFailure(status)];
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
    const path = organizationPath(tracking.organizationSlug, '/tracking/sessions');

    const result = await api.post<unknown>(path, { token, body: toUpsertPayload(tracking) });

    return toOutcome(result, {
        value: timeEntryIdOf,
        networkError: TRACKING_ERROR_CODE.UNKNOWN_ERROR,
        httpError: errorCode
    });
}
