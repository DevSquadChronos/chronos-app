import type { GetSessionResult, SessionInvalidatedPayload, SignInResult } from '@/contracts/auth';
import type { ListOrganizationsResult, ListTasksResult } from '@/contracts/organizations';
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

export interface AuthApi {
    signInWithPassword: (email: string, password: string) => Promise<SignInResult>;
    signInWithGoogle: () => Promise<SignInResult>;
    signOut: (opts?: { force?: boolean }) => Promise<{ ok: true }>;
    getSession: () => Promise<GetSessionResult>;
    onSessionInvalidated: (callback: (payload: SessionInvalidatedPayload) => void) => () => void;
    onSignedOut: (callback: () => void) => () => void;
}

export interface OrganizationsApi {
    list: () => Promise<ListOrganizationsResult>;
}

export interface TasksApi {
    list: (organizationSlug: string) => Promise<ListTasksResult>;
}

export interface TrackingApi {
    getState: () => Promise<TrackingResult>;
    start: (input: StartTrackingInput) => Promise<TrackingResult>;
    pause: () => Promise<TrackingResult>;
    resume: () => Promise<TrackingResult>;
    switchTask: (input: StartTrackingInput) => Promise<TrackingResult>;
    onStateChanged: (callback: (snapshot: TrackingSnapshot | null) => void) => () => void;
}

export interface IdleApi {
    getPrompt: () => Promise<GetIdlePromptResult>;
    working: (episodeId: string) => Promise<IdleResult>;
    notWorking: (episodeId: string) => Promise<IdleResult>;
    onPromptChanged: (callback: (prompt: IdlePrompt | null) => void) => () => void;
}

export interface ScreenshotApi {
    onCaptureWarning: (callback: (warning: ScreenshotWarning | null) => void) => () => void;
}

export interface SyncApi {
    getStatus: () => Promise<SyncStatus>;
    onStateChanged: (callback: (status: SyncStatus) => void) => () => void;
}

export interface PermissionsApi {
    getScreenRecordingStatus: () => Promise<ScreenRecordingStatus>;
    openScreenRecordingSettings: () => Promise<void>;
}

export interface WebAppApi {
    openTimeEdit: (input: WebAppOpenTimeEditInput) => Promise<WebAppOpenResult>;
    openTaskCreate: (input: WebAppOpenTaskCreateInput) => Promise<WebAppOpenResult>;
}

export interface WindowApi {
    getAppInfo: () => Promise<{ name: string; version: string; platform: string }>;
    auth: AuthApi;
    organizations: OrganizationsApi;
    tasks: TasksApi;
    tracking: TrackingApi;
    idle: IdleApi;
    screenshot: ScreenshotApi;
    sync: SyncApi;
    permissions: PermissionsApi;
    webApp: WebAppApi;
}

declare global {
    interface Window {
        api?: WindowApi;
    }
}
