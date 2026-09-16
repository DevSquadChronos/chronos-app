import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type { GetSessionResult, SessionInvalidatedPayload, SignInResult } from '../contracts/auth';
import type { ListOrganizationsResult, ListTasksResult } from '../contracts/organizations';
import type { StartTrackingInput, TrackingResult, TrackingSnapshot } from '../contracts/tracking';
import type { ScreenshotWarning } from '../contracts/screenshots';
import type { ScreenRecordingStatus } from '../contracts/permissions';
import type { GetIdlePromptResult, IdlePrompt, IdleResult } from '../contracts/idle';
import type { SyncStatus } from '../contracts/sync';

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
    },

    idle: {
        getPrompt: (): Promise<GetIdlePromptResult> => ipcRenderer.invoke('idle:get-prompt'),

        keep: (episodeId: string): Promise<IdleResult> =>
            ipcRenderer.invoke('idle:keep', { episodeId }),

        discard: (episodeId: string): Promise<IdleResult> =>
            ipcRenderer.invoke('idle:discard', { episodeId }),

        onPromptChanged: (callback: (prompt: IdlePrompt | null) => void): (() => void) => {
            const handler = (_event: IpcRendererEvent, prompt: IdlePrompt | null) =>
                callback(prompt);
            ipcRenderer.on('idle:on-prompt-changed', handler);
            return () => ipcRenderer.removeListener('idle:on-prompt-changed', handler);
        }
    },

    screenshot: {
        onCaptureWarning: (callback: (warning: ScreenshotWarning | null) => void): (() => void) => {
            const handler = (_event: IpcRendererEvent, warning: ScreenshotWarning | null) =>
                callback(warning);
            ipcRenderer.on('screenshot:on-capture-warning', handler);
            return () => ipcRenderer.removeListener('screenshot:on-capture-warning', handler);
        }
    },

    permissions: {
        getScreenRecordingStatus: (): Promise<ScreenRecordingStatus> =>
            ipcRenderer.invoke('permissions:get-screen-recording-status'),

        openScreenRecordingSettings: (): Promise<void> =>
            ipcRenderer.invoke('permissions:open-screen-recording-settings')
    },

    sync: {
        getStatus: (): Promise<SyncStatus> => ipcRenderer.invoke('sync:get-status'),

        onStateChanged: (callback: (status: SyncStatus) => void): (() => void) => {
            const handler = (_event: IpcRendererEvent, status: SyncStatus) => callback(status);
            ipcRenderer.on('sync:on-state-changed', handler);
            return () => ipcRenderer.removeListener('sync:on-state-changed', handler);
        }
    }
});
