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

export interface AssignedTask {
    id: number;
    title: string;
    project: { id: number; name: string };
}

export type ListAssignedTasksResult =
    { ok: true; tasks: AssignedTask[] } | { ok: false; error: TasksError };

export interface TasksApi {
    listAssigned: (organizationSlug: string) => Promise<ListAssignedTasksResult>;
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
