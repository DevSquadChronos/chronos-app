import { SYNC_FAILURE_KIND, type SyncFailureKind } from '@/contracts/sync';

export const HTTP_STATUS = {
    BAD_REQUEST: 400,
    UNAUTHORIZED: 401,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    CONFLICT: 409,
    UNPROCESSABLE_ENTITY: 422
} as const;

const ACCOUNT_STATUSES: readonly number[] = [HTTP_STATUS.UNAUTHORIZED, HTTP_STATUS.FORBIDDEN];

const SIGNATURE_STATUSES: readonly number[] = [HTTP_STATUS.BAD_REQUEST, HTTP_STATUS.CONFLICT];

const REJECTING_STATUSES: readonly number[] = [
    HTTP_STATUS.NOT_FOUND,
    HTTP_STATUS.UNPROCESSABLE_ENTITY
];

export function classifyHttpFailure(status: number): SyncFailureKind {
    if (ACCOUNT_STATUSES.includes(status)) return SYNC_FAILURE_KIND.ACCOUNT;
    if (REJECTING_STATUSES.includes(status)) return SYNC_FAILURE_KIND.REJECTED;
    if (SIGNATURE_STATUSES.includes(status)) return SYNC_FAILURE_KIND.SIGNATURE;

    return SYNC_FAILURE_KIND.RETRYABLE;
}
