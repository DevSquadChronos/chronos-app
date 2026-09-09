export const BASE_ERROR_CODE = {
    NETWORK_ERROR: 'network_error',
    SESSION_EXPIRED: 'session_expired',
    UNKNOWN_ERROR: 'unknown_error'
} as const;

export type BaseErrorCode = (typeof BASE_ERROR_CODE)[keyof typeof BASE_ERROR_CODE];

export interface BaseError<Code extends string = BaseErrorCode> {
    code: Code;
}
