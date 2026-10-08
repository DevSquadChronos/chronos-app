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
import { organizationPath, toOutcome } from '@/main/services/api';
import { signedApi } from '@/main/services/signing/signed-api';

const entryIdSchema = z.number().int().positive();

const sessionResponseSchema = z.object({
    session: z.object({
        time_entry_id: z.unknown().optional(),
        periods: z.unknown().optional()
    })
});

const periodResponseSchema = z.object({
    started_at: z.string(),
    time_entry_id: entryIdSchema.nullable()
});

export interface UpsertedPeriod {
    startedAt: string;
    timeEntryId: number | null;
}

export interface UpsertResult {
    timeEntryId: number | null;
    periods: UpsertedPeriod[];
}

function toUpsertedPeriods(periods: unknown): UpsertedPeriod[] {
    if (!Array.isArray(periods)) return [];

    return periods.flatMap((item): UpsertedPeriod[] => {
        const parsed = periodResponseSchema.safeParse(item);

        return parsed.success
            ? [{ startedAt: parsed.data.started_at, timeEntryId: parsed.data.time_entry_id }]
            : [];
    });
}

function toUpsertResult(data: unknown): UpsertResult {
    const parsed = sessionResponseSchema.safeParse(data);

    if (!parsed.success) return { timeEntryId: null, periods: [] };

    const timeEntryId = entryIdSchema.nullable().safeParse(parsed.data.session.time_entry_id);

    return {
        timeEntryId: timeEntryId.success ? timeEntryId.data : null,
        periods: toUpsertedPeriods(parsed.data.session.periods)
    };
}

const ERROR_CODE_BY_FAILURE: Record<SyncFailureKind, TrackingErrorCode> = {
    [SYNC_FAILURE_KIND.ACCOUNT]: TRACKING_ERROR_CODE.SESSION_EXPIRED,
    [SYNC_FAILURE_KIND.REJECTED]: TRACKING_ERROR_CODE.SESSION_REJECTED,
    [SYNC_FAILURE_KIND.SIGNATURE]: TRACKING_ERROR_CODE.UNKNOWN_ERROR,
    [SYNC_FAILURE_KIND.THROTTLED]: TRACKING_ERROR_CODE.UNKNOWN_ERROR,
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
): Promise<Outcome<UpsertResult, TrackingError>> {
    const path = organizationPath(tracking.organizationSlug, '/tracking/sessions');

    const result = await signedApi.post<unknown>(path, {
        token,
        body: toUpsertPayload(tracking)
    });

    return toOutcome(result, {
        value: toUpsertResult,
        networkError: TRACKING_ERROR_CODE.UNKNOWN_ERROR,
        httpError: errorCode
    });
}
