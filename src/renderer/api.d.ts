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
    trackedSecondsToday: number;
}

export type ListTasksResult =
    { ok: true; tasks: WorkspaceTask[] } | { ok: false; error: TasksError };

export interface TasksApi {
    list: (organizationSlug: string) => Promise<ListTasksResult>;
}

export type TrackingStatus = 'running' | 'paused';

export type TrackingSyncState = 'synced' | 'pending' | 'failed';

export interface TrackingSnapshot {
    sessionId: string;
    organizationSlug: string;
    task: { id: number; title: string; projectName: string };
    status: TrackingStatus;
    startedAt: string;
    accumulatedMs: number;
    runningSince: number | null;
    syncState: TrackingSyncState;
}

export interface StartTrackingInput {
    organizationSlug: string;
    taskId: number;
    taskTitle: string;
    projectName: string;
}

export type TrackingErrorCode =
    | 'already_tracking'
    | 'not_tracking'
    | 'not_running'
    | 'not_paused'
    | 'session_expired'
    | 'unknown_error';

export interface TrackingError {
    code: TrackingErrorCode;
}

export type TrackingResult =
    { ok: true; tracking: TrackingSnapshot | null } | { ok: false; error: TrackingError };

export interface TrackingApi {
    getState: () => Promise<TrackingResult>;
    start: (input: StartTrackingInput) => Promise<TrackingResult>;
    pause: () => Promise<TrackingResult>;
    resume: () => Promise<TrackingResult>;
    stop: () => Promise<TrackingResult>;
    switchTask: (input: StartTrackingInput) => Promise<TrackingResult>;
    onStateChanged: (callback: (snapshot: TrackingSnapshot | null) => void) => () => void;
}

export interface WindowApi {
    getAppInfo: () => Promise<{ name: string; version: string; platform: string }>;
    auth: AuthApi;
    organizations: OrganizationsApi;
    tasks: TasksApi;
    tracking: TrackingApi;
}

declare global {
    interface Window {
        api?: WindowApi;
    }
}
