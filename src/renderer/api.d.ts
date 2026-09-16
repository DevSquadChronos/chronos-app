import type { GetSessionResult, SessionInvalidatedPayload, SignInResult } from '../contracts/auth';
import type { ListOrganizationsResult, ListTasksResult } from '../contracts/organizations';
import type { StartTrackingInput, TrackingResult, TrackingSnapshot } from '../contracts/tracking';
import type { ScreenshotWarning } from '../contracts/screenshots';
import type { ScreenRecordingStatus } from '../contracts/permissions';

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
    getState: () => Promise<TrackingResult>;
    start: (input: StartTrackingInput) => Promise<TrackingResult>;
    pause: () => Promise<TrackingResult>;
    resume: () => Promise<TrackingResult>;
    switchTask: (input: StartTrackingInput) => Promise<TrackingResult>;
    onStateChanged: (callback: (snapshot: TrackingSnapshot | null) => void) => () => void;
}

export interface ScreenshotApi {
    onCaptureWarning: (callback: (warning: ScreenshotWarning | null) => void) => () => void;
}

export interface PermissionsApi {
    getScreenRecordingStatus: () => Promise<ScreenRecordingStatus>;
    openScreenRecordingSettings: () => Promise<void>;
}

export interface WindowApi {
    getAppInfo: () => Promise<{ name: string; version: string; platform: string }>;
    auth: AuthApi;
    organizations: OrganizationsApi;
    tasks: TasksApi;
    tracking: TrackingApi;
    screenshot: ScreenshotApi;
    permissions: PermissionsApi;
}

declare global {
    interface Window {
        api?: WindowApi;
    }
}
