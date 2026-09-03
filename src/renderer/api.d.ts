/**
 * Renderer-facing shape of the `window.api` bridge exposed by
 * `src/preload/preload.ts`. Keep in sync with it and with
 * `specs/feature-DTT-95/contracts/ipc-auth.md` (`.ai/rules/renderer.md` —
 * "Bridge typing"). Documentation only — renderer files are `.jsx`/`.js`.
 */

export type SignInMethod = 'password' | 'google';

export interface SessionSummary {
    signedIn: boolean;
    email: string | null;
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

/**
 * The optional, not-yet-implemented tracking interface referenced by
 * SignOutConfirmDialog (research.md — "Tracking-session interaction at
 * sign-out"). Always accessed via `window.api.tracking?.`; treat its absence
 * as "not tracking", never build it out here.
 */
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
