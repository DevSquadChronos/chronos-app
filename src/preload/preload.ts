import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type { GetSessionResult, SessionInvalidatedPayload, SignInResult } from '../contracts/auth';
import type { ListOrganizationsResult, ListTasksResult } from '../contracts/organizations';
import type { StartTrackingInput, TrackingResult, TrackingSnapshot } from '../contracts/tracking';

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
    },

    tracking: {
        getState: (): Promise<TrackingResult> => ipcRenderer.invoke('tracking:get-state'),

        start: (input: StartTrackingInput): Promise<TrackingResult> =>
            ipcRenderer.invoke('tracking:start', input),

        discard: (): Promise<TrackingResult> => ipcRenderer.invoke('tracking:discard'),

        pause: (): Promise<TrackingResult> => ipcRenderer.invoke('tracking:pause'),

        resume: (): Promise<TrackingResult> => ipcRenderer.invoke('tracking:resume'),

        switchTask: (input: StartTrackingInput): Promise<TrackingResult> =>
            ipcRenderer.invoke('tracking:switch', input),

        onStateChanged: (callback: (snapshot: TrackingSnapshot | null) => void): (() => void) => {
            const handler = (_event: IpcRendererEvent, snapshot: TrackingSnapshot | null) =>
                callback(snapshot);
            ipcRenderer.on('tracking:on-state-changed', handler);
            return () => ipcRenderer.removeListener('tracking:on-state-changed', handler);
        }
    }
});
