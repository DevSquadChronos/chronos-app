export type AuthErrorCode =
    | 'invalid_credentials'
    | 'email_not_verified'
    | 'google_no_account'
    | 'google_cancelled'
    | 'network_error'
    | 'session_expired'
    | 'unknown_error';

export interface AuthError {
    code: AuthErrorCode;
}
