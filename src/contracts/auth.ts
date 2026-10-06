import { BASE_ERROR_CODE, type BaseError } from './errors';

export type SignInMethod = 'password' | 'google';

export interface SessionSummary {
    signedIn: boolean;
    email: string | null;
    name: string | null;
    avatar: string | null;
    signInMethod: SignInMethod | null;
}

export const AUTH_ERROR_CODE = {
    ...BASE_ERROR_CODE,
    INVALID_CREDENTIALS: 'invalid_credentials',
    EMAIL_NOT_VERIFIED: 'email_not_verified',
    GOOGLE_NO_ACCOUNT: 'google_no_account',
    GOOGLE_CANCELLED: 'google_cancelled'
} as const;

export type AuthErrorCode = (typeof AUTH_ERROR_CODE)[keyof typeof AUTH_ERROR_CODE];

export interface AuthError extends BaseError<AuthErrorCode> {}

export type SignInResult = { ok: true; session: SessionSummary } | { ok: false; error: AuthError };

export type GetSessionResult =
    ({ signedIn: true } & SessionSummary) | { signedIn: false; reason: 'session_expired' | null };

export interface SessionInvalidatedPayload {
    reason: string;
}

export const SIGN_OUT_ERROR_CODE = {
    SYNC_PENDING: 'sync_pending',
    OFFLINE: 'offline'
} as const;

export type SignOutErrorCode = (typeof SIGN_OUT_ERROR_CODE)[keyof typeof SIGN_OUT_ERROR_CODE];

export interface SignOutError {
    code: SignOutErrorCode;
    pendingCount: number;
}

export type SignOutResult = { ok: true } | { ok: false; error: SignOutError };
