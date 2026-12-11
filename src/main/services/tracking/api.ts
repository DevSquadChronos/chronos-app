import { z } from 'zod';
import { SYNC_FAILURE_KIND } from '@/contracts/sync';
import type { SyncFailureKind } from '@/contracts/sync';
import { TRACKING_ERROR_CODE } from '@/contracts/tracking';
import type { TrackingError, TrackingErrorCode, TrackingStatus } from '@/contracts/tracking';
import { HTTP_STATUS, classifyHttpFailure } from '@/main/constants/http-status';
import { organizationPath, toOutcome } from '@/main/services/api';
import { signedApi } from '@/main/services/signing/signed-api';
import { noteThrottled } from '@/main/services/sync/backoff';
import type { Outcome } from '@/main/types/global';
import type { TrackingSession } from '@/main/types/models';

const ERROR_CODE_BY_FAILURE: Record<SyncFailureKind, TrackingErrorCode> = {
    [SYNC_FAILURE_KIND.ACCOUNT]: TRACKING_ERROR_CODE.SESSION_EXPIRED,
    [SYNC_FAILURE_KIND.REJECTED]: TRACKING_ERROR_CODE.SESSION_REJECTED,
    [SYNC_FAILURE_KIND.SIGNATURE]: TRACKING_ERROR_CODE.UNKNOWN_ERROR,
    [SYNC_FAILURE_KIND.THROTTLED]: TRACKING_ERROR_CODE.UNKNOWN_ERROR,
    [SYNC_FAILURE_KIND.RETRYABLE]: TRACKING_ERROR_CODE.UNKNOWN_ERROR
};

const projectArchivedSchema = z.object({
    errors: z.object({ project: z.array(z.string()).min(1) })
});

function errorCode(status: number, data: unknown): TrackingErrorCode {
    if (
        status === HTTP_STATUS.UNPROCESSABLE_ENTITY &&
        projectArchivedSchema.safeParse(data).success
    ) {
        return TRACKING_ERROR_CODE.PROJECT_ARCHIVED;
    }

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
): Promise<Outcome<void, TrackingError>> {
    const path = organizationPath(tracking.organizationSlug, '/tracking/sessions');

    const result = await signedApi.post<unknown>(path, {
        token,
        body: toUpsertPayload(tracking)
    });

    return toOutcome(result, {
        value: () => undefined,
        networkError: TRACKING_ERROR_CODE.UNKNOWN_ERROR,
        httpError: (status, data) => {
            if (classifyHttpFailure(status) === SYNC_FAILURE_KIND.THROTTLED) {
                noteThrottled(tracking.clientSessionId);
            }

            return errorCode(status, data);
        }
    });
}
