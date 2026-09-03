export const AUTH_ERROR_CODE = {
    INVALID_CREDENTIALS: 'invalid_credentials',
    EMAIL_NOT_VERIFIED: 'email_not_verified',
    GOOGLE_NO_ACCOUNT: 'google_no_account',
    GOOGLE_CANCELLED: 'google_cancelled',
    NETWORK_ERROR: 'network_error',
    SESSION_EXPIRED: 'session_expired',
    UNKNOWN_ERROR: 'unknown_error'
} as const;

export type AuthErrorCode = (typeof AUTH_ERROR_CODE)[keyof typeof AUTH_ERROR_CODE];

export interface AuthError {
    code: AuthErrorCode;
}
