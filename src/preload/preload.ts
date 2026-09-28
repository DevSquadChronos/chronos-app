import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import { IPC_CHANNELS } from '@/contracts/channels';
import type {
    GetSessionResult,
    SessionInvalidatedPayload,
    SignInResult,
    SignOutResult
} from '@/contracts/auth';
import type { ListOrganizationsResult, ListTasksResult } from '@/contracts/organizations';
import type { ListTimeEntriesResult } from '@/contracts/time-entries';
import type { GetTimeSummaryResult } from '@/contracts/time-summary';
import type { StartTrackingInput, TrackingResult, TrackingSnapshot } from '@/contracts/tracking';
import type { ScreenshotWarning } from '@/contracts/screenshots';
import type { ScreenRecordingStatus } from '@/contracts/permissions';
import type { GetIdlePromptResult, IdlePrompt, IdleResult } from '@/contracts/idle';
import type { SyncStatus } from '@/contracts/sync';
import type {
    WebAppOpenResult,
    WebAppOpenTaskCreateInput,
    WebAppOpenTimeEditInput
} from '@/contracts/webapp';

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
    const handler = (_event: IpcRendererEvent, payload: T) => callback(payload);

    ipcRenderer.on(channel, handler);

    return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('api', {
    getAppInfo: (): Promise<{ name: string; version: string; platform: string }> =>
        ipcRenderer.invoke(IPC_CHANNELS.app.info),

    auth: {
        signInWithPassword: (email: string, password: string): Promise<SignInResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.auth.signInWithPassword, { email, password }),

        signInWithGoogle: (): Promise<SignInResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.auth.signInWithGoogle),

        signOut: (opts?: { force?: boolean }): Promise<SignOutResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.auth.signOut, opts ?? {}),

        getSession: (): Promise<GetSessionResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.auth.getSession),

        onSessionInvalidated: (
            callback: (payload: SessionInvalidatedPayload) => void
        ): (() => void) => subscribe(IPC_CHANNELS.auth.onSessionInvalidated, callback)
    },

    organizations: {
        list: (): Promise<ListOrganizationsResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.organizations.list)
    },

    tasks: {
        list: (organizationSlug: string): Promise<ListTasksResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.tasks.list, { organizationSlug })
    },

    timeSummary: {
        get: (organizationSlug: string): Promise<GetTimeSummaryResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.timeSummary.get, { organizationSlug })
    },

    timeEntries: {
        list: (organizationSlug: string): Promise<ListTimeEntriesResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.timeEntries.list, { organizationSlug }),

        openProject: (organizationSlug: string, projectId: number): Promise<void> =>
            ipcRenderer.invoke(IPC_CHANNELS.timeEntries.openProject, {
                organizationSlug,
                projectId
            })
    },

    tracking: {
        getState: (): Promise<TrackingResult> => ipcRenderer.invoke(IPC_CHANNELS.tracking.getState),

        start: (input: StartTrackingInput): Promise<TrackingResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.tracking.start, input),

        pause: (): Promise<TrackingResult> => ipcRenderer.invoke(IPC_CHANNELS.tracking.pause),

        resume: (): Promise<TrackingResult> => ipcRenderer.invoke(IPC_CHANNELS.tracking.resume),

        switchTask: (input: StartTrackingInput): Promise<TrackingResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.tracking.switchTask, input),

        onStateChanged: (callback: (snapshot: TrackingSnapshot | null) => void): (() => void) =>
            subscribe(IPC_CHANNELS.tracking.onStateChanged, callback)
    },

    idle: {
        getPrompt: (): Promise<GetIdlePromptResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.idle.getPrompt),

        working: (episodeId: string): Promise<IdleResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.idle.working, { episodeId }),

        notWorking: (episodeId: string): Promise<IdleResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.idle.notWorking, { episodeId }),

        onPromptChanged: (callback: (prompt: IdlePrompt | null) => void): (() => void) =>
            subscribe(IPC_CHANNELS.idle.onPromptChanged, callback)
    },

    screenshot: {
        onCaptureWarning: (callback: (warning: ScreenshotWarning | null) => void): (() => void) =>
            subscribe(IPC_CHANNELS.screenshot.onCaptureWarning, callback)
    },

    permissions: {
        getScreenRecordingStatus: (): Promise<ScreenRecordingStatus> =>
            ipcRenderer.invoke(IPC_CHANNELS.permissions.getScreenRecordingStatus),

        openScreenRecordingSettings: (): Promise<void> =>
            ipcRenderer.invoke(IPC_CHANNELS.permissions.openScreenRecordingSettings)
    },

    sync: {
        getStatus: (): Promise<SyncStatus> => ipcRenderer.invoke(IPC_CHANNELS.sync.getStatus),

        onStateChanged: (callback: (status: SyncStatus) => void): (() => void) =>
            subscribe(IPC_CHANNELS.sync.onStateChanged, callback)
    },

    webApp: {
        openTimeEdit: (input: WebAppOpenTimeEditInput): Promise<WebAppOpenResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.webApp.openTimeEdit, input),

        openTaskCreate: (input: WebAppOpenTaskCreateInput): Promise<WebAppOpenResult> =>
            ipcRenderer.invoke(IPC_CHANNELS.webApp.openTaskCreate, input)
    }
});
