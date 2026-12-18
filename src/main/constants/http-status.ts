import { SYNC_FAILURE_KIND } from '@/contracts/sync';
import type { SyncFailureKind } from '@/contracts/sync';

export const HTTP_STATUS = {
    BAD_REQUEST: 400,
    UNAUTHORIZED: 401,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    CONFLICT: 409,
    PAYLOAD_TOO_LARGE: 413,
    UNPROCESSABLE_ENTITY: 422,
    UPGRADE_REQUIRED: 426,
    TOO_MANY_REQUESTS: 429,
    SERVICE_UNAVAILABLE: 503
} as const;

const ACCOUNT_STATUSES: readonly number[] = [HTTP_STATUS.UNAUTHORIZED];

const SIGNATURE_STATUSES: readonly number[] = [HTTP_STATUS.BAD_REQUEST, HTTP_STATUS.CONFLICT];

const REJECTING_STATUSES: readonly number[] = [
    HTTP_STATUS.FORBIDDEN,
    HTTP_STATUS.NOT_FOUND,
    HTTP_STATUS.PAYLOAD_TOO_LARGE,
    HTTP_STATUS.UNPROCESSABLE_ENTITY
];

export function classifyHttpFailure(status: number): SyncFailureKind {
    if (ACCOUNT_STATUSES.includes(status)) {
        return SYNC_FAILURE_KIND.ACCOUNT;
    }

    if (REJECTING_STATUSES.includes(status)) {
        return SYNC_FAILURE_KIND.REJECTED;
    }

    if (SIGNATURE_STATUSES.includes(status)) {
        return SYNC_FAILURE_KIND.SIGNATURE;
    }

    if (status === HTTP_STATUS.TOO_MANY_REQUESTS) {
        return SYNC_FAILURE_KIND.THROTTLED;
    }

    return SYNC_FAILURE_KIND.RETRYABLE;
}
