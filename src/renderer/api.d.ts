export type SignInMethod = 'password' | 'google';

export interface SessionSummary {
    signedIn: boolean;
    email: string | null;
    name: string | null;
    avatar: string | null;
    signInMethod: SignInMethod | null;
}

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

export type SignInResult = { ok: true; session: SessionSummary } | { ok: false; error: AuthError };

export type GetSessionResult =
    ({ signedIn: true } & SessionSummary) | { signedIn: false; reason: 'session_expired' | null };

export interface SessionInvalidatedPayload {
    reason: string;
}

export interface AuthApi {
    signInWithPassword: (email: string, password: string) => Promise<SignInResult>;
    signInWithGoogle: () => Promise<SignInResult>;
    signOut: (opts?: { force?: boolean }) => Promise<{ ok: true }>;
    getSession: () => Promise<GetSessionResult>;
    onSessionInvalidated: (callback: (payload: SessionInvalidatedPayload) => void) => () => void;
}

export interface TrackingApi {
    getActiveEntry: () => Promise<{ id: string } | null>;
    stopActiveEntry: () => Promise<void>;
}

export interface WindowApi {
    getAppInfo: () => Promise<{ name: string; version: string; platform: string }>;
    auth: AuthApi;
    tracking?: TrackingApi;
}

declare global {
    interface Window {
        api?: WindowApi;
    }
}
