import type { AboutInfo, AboutOpenResult } from '@/contracts/about';
import type {
    GetSessionResult,
    SessionInvalidatedPayload,
    SessionSummary,
    SignInResult,
    SignOutResult
} from '@/contracts/auth';
import type { CreateEventTaskResult, ListCalendarEventsResult } from '@/contracts/calendar';
import type { ClockNow } from '@/contracts/clock';
import type { GitRemotesStatus } from '@/contracts/git-remotes';
import type { GetIdlePromptResult, IdlePrompt, IdleResult } from '@/contracts/idle';
import type {
    ListOrganizationsResult,
    ListTasksResult,
    SetActiveOrganizationResult,
    SetTaskPinnedResult,
    CreateTaskResult,
    ListProjectsResult,
    NewTaskDraft,
    TaskLocalOverlayEntry
} from '@/contracts/organizations';
import type { ScreenRecordingStatus } from '@/contracts/permissions';
import type { ScreenshotWarning } from '@/contracts/screenshots';
import type { SyncStatus } from '@/contracts/sync';
import type { GetDailyGoalResult } from '@/contracts/target-hours';
import type { TimeDataChange } from '@/contracts/time-data';
import type { ListTimeEntriesResult } from '@/contracts/time-entries';
import type { GetTimeSummaryResult } from '@/contracts/time-summary';
import type {
    RemoveTimeboxResult,
    SaveTimeboxResult,
    TimeboxAlert,
    TimeboxDraft
} from '@/contracts/timebox';
import type { TimezoneResult } from '@/contracts/timezone';
import type {
    TrackReminderSettings,
    TrackReminderSettingsResult
} from '@/contracts/track-reminder';
import type { StartTrackingInput, TrackingResult, TrackingSnapshot } from '@/contracts/tracking';
import type { TrayMenuState } from '@/contracts/tray';
import type { AppInfo, UpdateStatus } from '@/contracts/update';
import type { WebAppOpenResult, WebAppOpenTimeEditInput } from '@/contracts/webapp';

export interface AuthApi {
    signIn: () => Promise<SignInResult>;
    cancelSignIn: () => Promise<void>;
    signOut: (opts?: { force?: boolean }) => Promise<SignOutResult>;
    getSession: () => Promise<GetSessionResult>;
    onSessionInvalidated: (callback: (payload: SessionInvalidatedPayload) => void) => () => void;
    onSignedOut: (callback: () => void) => () => void;
    onSessionUpdated: (callback: (session: SessionSummary) => void) => () => void;
}

export interface OrganizationsApi {
    list: () => Promise<ListOrganizationsResult>;
    setActive: (organizationSlug: string | null) => Promise<SetActiveOrganizationResult>;
}

export interface TasksApi {
    list: (organizationSlug: string) => Promise<ListTasksResult>;
    localOverlay: (organizationSlug: string) => Promise<TaskLocalOverlayEntry[]>;
    setPinned: (
        organizationSlug: string,
        taskId: number,
        pinned: boolean
    ) => Promise<SetTaskPinnedResult>;
    create: (organizationSlug: string, draft: NewTaskDraft) => Promise<CreateTaskResult>;
}

export interface CalendarApi {
    listEvents: () => Promise<ListCalendarEventsResult>;
    createEventTask: (organizationSlug: string, eventId: string) => Promise<CreateEventTaskResult>;
}

export interface TimeboxApi {
    create: (
        organizationSlug: string,
        taskId: number,
        draft: TimeboxDraft
    ) => Promise<SaveTimeboxResult>;
    update: (
        organizationSlug: string,
        taskId: number,
        draft: TimeboxDraft
    ) => Promise<SaveTimeboxResult>;
    remove: (organizationSlug: string, taskId: number) => Promise<RemoveTimeboxResult>;
    onAlert: (callback: (alert: TimeboxAlert) => void) => () => void;
}

export interface TrackReminderApi {
    getSettings: () => Promise<TrackReminderSettingsResult>;
    setEnabled: (enabled: boolean) => Promise<TrackReminderSettingsResult>;
    setFirstReminderMinutes: (minutes: number) => Promise<TrackReminderSettingsResult>;
    onSettingsChanged: (callback: (settings: TrackReminderSettings) => void) => () => void;
}

export interface ProjectsApi {
    list: (organizationSlug: string) => Promise<ListProjectsResult>;
}

export interface TimeSummaryApi {
    get: (organizationSlug: string) => Promise<GetTimeSummaryResult>;
}

export interface TargetHoursApi {
    getDailyGoal: (organizationSlug: string) => Promise<GetDailyGoalResult>;
}

export interface TimezoneApi {
    getState: (organizationSlug: string) => Promise<TimezoneResult>;
    set: (organizationSlug: string, timezone: string | null) => Promise<TimezoneResult>;
    getEffective: () => Promise<string | null>;
    onChanged: (callback: (timezone: string | null) => void) => () => void;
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
    stop: () => Promise<TrackingResult>;
    switchTask: (input: StartTrackingInput) => Promise<TrackingResult>;
    onStateChanged: (callback: (snapshot: TrackingSnapshot | null) => void) => () => void;
    onProjectArchived: (callback: () => void) => () => void;
}

export interface IdleApi {
    getPrompt: () => Promise<GetIdlePromptResult>;
    working: (episodeId: string) => Promise<IdleResult>;
    notWorking: (episodeId: string) => Promise<IdleResult>;
    dismiss: (episodeId: string) => Promise<IdleResult>;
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

export interface GitRemotesApi {
    getStatus: () => Promise<GitRemotesStatus>;
    onStatusChanged: (callback: (status: GitRemotesStatus) => void) => () => void;
    openPrivacySettings: () => Promise<void>;
}

export interface ClockApi {
    getNow: () => Promise<ClockNow>;
    onChanged: (callback: () => void) => () => void;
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
    onShown: (callback: () => void) => () => void;
    openWindow: () => Promise<void>;
    signOut: () => Promise<void>;
    quit: () => Promise<void>;
    setHeight: (height: number) => Promise<void>;
    dismiss: () => Promise<void>;
}

export interface WebAppApi {
    openTimeEdit: (input: WebAppOpenTimeEditInput) => Promise<WebAppOpenResult>;
    openIntegrations: (organizationSlug: string) => Promise<WebAppOpenResult>;
}

export interface UpdatesApi {
    getStatus: () => Promise<UpdateStatus>;
    check: () => Promise<UpdateStatus>;
    quitAndInstall: () => Promise<void>;
    onStatusChanged: (callback: (status: UpdateStatus) => void) => () => void;
}

export interface AboutApi {
    getInfo: () => Promise<AboutInfo>;
    openLicense: () => Promise<AboutOpenResult>;
    openSource: () => Promise<AboutOpenResult>;
    setHeight: (height: number) => Promise<void>;
}

export interface LanguageApi {
    set: (language: string) => Promise<boolean>;
}

export interface WindowApi {
    getAppInfo: () => Promise<AppInfo>;
    about: AboutApi;
    language: LanguageApi;
    updates: UpdatesApi;
    auth: AuthApi;
    organizations: OrganizationsApi;
    projects: ProjectsApi;
    tasks: TasksApi;
    calendar: CalendarApi;
    timebox: TimeboxApi;
    trackReminder: TrackReminderApi;
    timeSummary: TimeSummaryApi;
    targetHours: TargetHoursApi;
    timezone: TimezoneApi;
    timeEntries: TimeEntriesApi;
    tracking: TrackingApi;
    idle: IdleApi;
    screenshot: ScreenshotApi;
    sync: SyncApi;
    gitRemotes: GitRemotesApi;
    clock: ClockApi;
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
