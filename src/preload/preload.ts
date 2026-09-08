import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';

type SignInMethod = 'password' | 'google';

interface SessionSummary {
    signedIn: boolean;
    email: string | null;
    name: string | null;
    avatar: string | null;
    signInMethod: SignInMethod | null;
}

type AuthErrorCode =
    | 'invalid_credentials'
    | 'email_not_verified'
    | 'google_no_account'
    | 'google_cancelled'
    | 'network_error'
    | 'session_expired'
    | 'unknown_error';

interface AuthError {
    code: AuthErrorCode;
}

type SignInResult = { ok: true; session: SessionSummary } | { ok: false; error: AuthError };

type GetSessionResult =
    ({ signedIn: true } & SessionSummary) | { signedIn: false; reason: 'session_expired' | null };

interface OrganizationSummary {
    id: number;
    slug: string;
    name: string;
    role: string;
    isCurrent: boolean;
}

type TasksErrorCode = 'network_error' | 'session_expired' | 'forbidden' | 'unknown_error';

interface TasksError {
    code: TasksErrorCode;
}

type ListOrganizationsResult =
    { ok: true; organizations: OrganizationSummary[] } | { ok: false; error: TasksError };

interface AssignedTask {
    id: number;
    title: string;
    project: { id: number; name: string };
}

type ListAssignedTasksResult =
    { ok: true; tasks: AssignedTask[] } | { ok: false; error: TasksError };

interface SessionInvalidatedPayload {
    reason: string;
}

type TrackingStatus = 'running' | 'paused';

type TrackingSyncState = 'synced' | 'pending' | 'failed';

interface TrackingSnapshot {
    sessionId: string;
    organizationSlug: string;
    task: { id: number; title: string; projectName: string };
    status: TrackingStatus;
    startedAt: string;
    accumulatedMs: number;
    runningSince: number | null;
    syncState: TrackingSyncState;
}

interface StartTrackingInput {
    organizationSlug: string;
    taskId: number;
    taskTitle: string;
    projectName: string;
}

type TrackingErrorCode =
    | 'already_tracking'
    | 'not_tracking'
    | 'not_running'
    | 'not_paused'
    | 'session_expired'
    | 'unknown_error';

type TrackingResult =
    | { ok: true; tracking: TrackingSnapshot | null }
    | { ok: false; error: { code: TrackingErrorCode } };

contextBridge.exposeInMainWorld('api', {
    getAppInfo: (): Promise<{ name: string; version: string; platform: string }> =>
        ipcRenderer.invoke('app:info'),

    auth: {
        signInWithPassword: (email: string, password: string): Promise<SignInResult> =>
            ipcRenderer.invoke('auth:sign-in-with-password', { email, password }),

        signInWithGoogle: (): Promise<SignInResult> =>
            ipcRenderer.invoke('auth:sign-in-with-google'),

        signOut: (opts?: { force?: boolean }): Promise<{ ok: true }> =>
            ipcRenderer.invoke('auth:sign-out', opts ?? {}),

        getSession: (): Promise<GetSessionResult> => ipcRenderer.invoke('auth:get-session'),

        onSessionInvalidated: (
            callback: (payload: SessionInvalidatedPayload) => void
        ): (() => void) => {
            const handler = (_event: IpcRendererEvent, payload: SessionInvalidatedPayload) =>
                callback(payload);
            ipcRenderer.on('auth:on-session-invalidated', handler);
            return () => ipcRenderer.removeListener('auth:on-session-invalidated', handler);
        }
    },

    organizations: {
        list: (): Promise<ListOrganizationsResult> => ipcRenderer.invoke('organizations:list')
    },

    tasks: {
        listAssigned: (organizationSlug: string): Promise<ListAssignedTasksResult> =>
            ipcRenderer.invoke('tasks:list-assigned', { organizationSlug })
    },

    tracking: {
        getState: (): Promise<TrackingResult> => ipcRenderer.invoke('tracking:get-state'),

        start: (input: StartTrackingInput): Promise<TrackingResult> =>
            ipcRenderer.invoke('tracking:start', input),

        pause: (): Promise<TrackingResult> => ipcRenderer.invoke('tracking:pause'),

        resume: (): Promise<TrackingResult> => ipcRenderer.invoke('tracking:resume'),

        stop: (): Promise<TrackingResult> => ipcRenderer.invoke('tracking:stop'),

        onStateChanged: (callback: (snapshot: TrackingSnapshot | null) => void): (() => void) => {
            const handler = (_event: IpcRendererEvent, snapshot: TrackingSnapshot | null) =>
                callback(snapshot);
            ipcRenderer.on('tracking:on-state-changed', handler);
            return () => ipcRenderer.removeListener('tracking:on-state-changed', handler);
        }
    }
});
