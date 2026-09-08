import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type { GetSessionResult, SessionInvalidatedPayload, SignInResult } from '../contracts/auth';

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

interface WorkspaceTask {
    id: number;
    title: string;
    project: { id: number; name: string };
}

type ListTasksResult = { ok: true; tasks: WorkspaceTask[] } | { ok: false; error: TasksError };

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
        list: (organizationSlug: string): Promise<ListTasksResult> =>
            ipcRenderer.invoke('tasks:list', { organizationSlug })
    }
});
