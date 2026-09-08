import type { GetSessionResult, SessionInvalidatedPayload, SignInResult } from '../contracts/auth';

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
