import type {
    GetSessionResult,
    SessionInvalidatedPayload,
    SignInResult,
    SignOutResult
} from '@/contracts/auth';
import type {
    ListOrganizationsResult,
    ListTasksResult,
    SetActiveOrganizationResult,
    RecentDayTotal,
    SetTaskPinnedResult,
    CreateTaskResult,
    ListProjectsResult,
    NewTaskDraft,
    TaskLocalOverlayEntry
} from '@/contracts/organizations';
import type { StartTrackingInput, TrackingResult, TrackingSnapshot } from '@/contracts/tracking';
import type { ScreenshotWarning } from '@/contracts/screenshots';
import type { ScreenRecordingStatus } from '@/contracts/permissions';
import type { GetIdlePromptResult, IdlePrompt, IdleResult } from '@/contracts/idle';
import type { SyncStatus } from '@/contracts/sync';
import type { TimeDataChange } from '@/contracts/time-data';
import type { TrayMenuState, TrayShownInfo } from '@/contracts/tray';
import type { GetTimeSummaryResult } from '@/contracts/time-summary';
import type { ListTimeEntriesResult } from '@/contracts/time-entries';
import type {
    WebAppOpenResult,
    WebAppOpenTaskCreateInput,
    WebAppOpenTimeEditInput
} from '@/contracts/webapp';

export interface AuthApi {
    signInWithPassword: (email: string, password: string) => Promise<SignInResult>;
    signInWithGoogle: () => Promise<SignInResult>;
    signOut: (opts?: { force?: boolean }) => Promise<SignOutResult>;
    getSession: () => Promise<GetSessionResult>;
    onSessionInvalidated: (callback: (payload: SessionInvalidatedPayload) => void) => () => void;
    onSignedOut: (callback: () => void) => () => void;
}

export interface OrganizationsApi {
    list: () => Promise<ListOrganizationsResult>;
    setActive: (organizationSlug: string | null) => Promise<SetActiveOrganizationResult>;
}

export interface TasksApi {
    list: (organizationSlug: string) => Promise<ListTasksResult>;
    localOverlay: (organizationSlug: string) => Promise<TaskLocalOverlayEntry[]>;
    recentDayTotals: (organizationSlug: string) => Promise<RecentDayTotal[]>;
    setPinned: (
        organizationSlug: string,
        taskId: number,
        pinned: boolean
    ) => Promise<SetTaskPinnedResult>;
    create: (organizationSlug: string, draft: NewTaskDraft) => Promise<CreateTaskResult>;
}

export interface ProjectsApi {
    list: (organizationSlug: string) => Promise<ListProjectsResult>;
}

export interface TimeSummaryApi {
    get: (organizationSlug: string) => Promise<GetTimeSummaryResult>;
}

export interface TimeEntriesApi {
    list: (organizationSlug: string) => Promise<ListTimeEntriesResult>;
    openProject: (organizationSlug: string, projectId: number) => Promise<void>;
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
    recheck: () => Promise<void>;
    onStateChanged: (callback: (status: SyncStatus) => void) => () => void;
}

export interface TimeDataApi {
    onChanged: (callback: (change: TimeDataChange) => void) => () => void;
}

export interface PermissionsApi {
    getScreenRecordingStatus: () => Promise<ScreenRecordingStatus>;
    openScreenRecordingSettings: () => Promise<void>;
}

export interface TrayApi {
    getMenuState: () => Promise<TrayMenuState>;
    onMenuState: (callback: (state: TrayMenuState) => void) => () => void;
    onShown: (callback: (info: TrayShownInfo) => void) => () => void;
    setFlyouts: (depth: number) => Promise<void>;
    signOut: () => Promise<void>;
    quit: () => Promise<void>;
    setHeight: (height: number) => Promise<void>;
    dismiss: () => Promise<void>;
}

export interface WebAppApi {
    openTimeEdit: (input: WebAppOpenTimeEditInput) => Promise<WebAppOpenResult>;
    openTaskCreate: (input: WebAppOpenTaskCreateInput) => Promise<WebAppOpenResult>;
}

export interface WindowApi {
    getAppInfo: () => Promise<{ name: string; version: string; platform: string }>;
    auth: AuthApi;
    organizations: OrganizationsApi;
    projects: ProjectsApi;
    tasks: TasksApi;
    timeSummary: TimeSummaryApi;
    timeEntries: TimeEntriesApi;
    tracking: TrackingApi;
    idle: IdleApi;
    screenshot: ScreenshotApi;
    sync: SyncApi;
    timeData: TimeDataApi;
    permissions: PermissionsApi;
    tray: TrayApi;
    webApp: WebAppApi;
}

declare global {
    interface Window {
        api?: WindowApi;
    }
}
