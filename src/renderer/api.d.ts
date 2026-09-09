import type { GetSessionResult, SessionInvalidatedPayload, SignInResult } from '../contracts/auth';
import type { ListOrganizationsResult, ListTasksResult } from '../contracts/organizations';

export interface AuthApi {
    signInWithPassword: (email: string, password: string) => Promise<SignInResult>;
    signInWithGoogle: () => Promise<SignInResult>;
    signOut: (opts?: { force?: boolean }) => Promise<{ ok: true }>;
    getSession: () => Promise<GetSessionResult>;
    onSessionInvalidated: (callback: (payload: SessionInvalidatedPayload) => void) => () => void;
}

export interface OrganizationsApi {
    list: () => Promise<ListOrganizationsResult>;
}

export interface TasksApi {
    list: (organizationSlug: string) => Promise<ListTasksResult>;
}

export interface TrackingApi {
    getActiveEntry: () => Promise<{ id: string } | null>;
    stopActiveEntry: () => Promise<void>;
}

export interface WindowApi {
    getAppInfo: () => Promise<{ name: string; version: string; platform: string }>;
    auth: AuthApi;
    organizations: OrganizationsApi;
    tasks: TasksApi;
    tracking?: TrackingApi;
}

declare global {
    interface Window {
        api?: WindowApi;
    }
}
