import type { GetSessionResult, SessionInvalidatedPayload, SignInResult } from '../contracts/auth';

export interface AuthApi {
    signInWithPassword: (email: string, password: string) => Promise<SignInResult>;
    signInWithGoogle: () => Promise<SignInResult>;
    signOut: (opts?: { force?: boolean }) => Promise<{ ok: true }>;
    getSession: () => Promise<GetSessionResult>;
    onSessionInvalidated: (callback: (payload: SessionInvalidatedPayload) => void) => () => void;
}

export interface OrganizationSummary {
    id: number;
    slug: string;
    name: string;
    role: string;
    isCurrent: boolean;
}

export type TasksErrorCode = 'network_error' | 'session_expired' | 'forbidden' | 'unknown_error';

export interface TasksError {
    code: TasksErrorCode;
}

export type ListOrganizationsResult =
    { ok: true; organizations: OrganizationSummary[] } | { ok: false; error: TasksError };

export interface OrganizationsApi {
    list: () => Promise<ListOrganizationsResult>;
}

export interface WorkspaceTask {
    id: number;
    title: string;
    project: { id: number; name: string };
}

export type ListTasksResult =
    { ok: true; tasks: WorkspaceTask[] } | { ok: false; error: TasksError };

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
