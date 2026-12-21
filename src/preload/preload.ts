import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type { AboutInfo, AboutOpenResult } from '@/contracts/about';
import type { OpenTaskInput } from '@/contracts/alerts';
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

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
    const handler = (_event: IpcRendererEvent, payload: T) => callback(payload);

    ipcRenderer.on(channel, handler);

    return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('api', {
    getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke('app:info'),

    about: {
        getInfo: (): Promise<AboutInfo> => ipcRenderer.invoke('about:get-info'),

        openLicense: (): Promise<AboutOpenResult> => ipcRenderer.invoke('about:open-license'),

        openSource: (): Promise<AboutOpenResult> => ipcRenderer.invoke('about:open-source'),

        setHeight: (height: number): Promise<void> =>
            ipcRenderer.invoke('about:set-height', { height })
    },

    language: {
        set: (language: string): Promise<boolean> => ipcRenderer.invoke('language:set', language)
    },

    updates: {
        getStatus: (): Promise<UpdateStatus> => ipcRenderer.invoke('updates:get-status'),

        check: (): Promise<UpdateStatus> => ipcRenderer.invoke('updates:check'),

        quitAndInstall: (): Promise<void> => ipcRenderer.invoke('updates:quit-and-install'),

        onStatusChanged: (callback: (status: UpdateStatus) => void): (() => void) =>
            subscribe('updates:on-status-changed', callback)
    },

    auth: {
        signIn: (): Promise<SignInResult> => ipcRenderer.invoke('auth:sign-in'),

        cancelSignIn: (): Promise<void> => ipcRenderer.invoke('auth:cancel-sign-in'),

        signOut: (opts?: { force?: boolean }): Promise<SignOutResult> =>
            ipcRenderer.invoke('auth:sign-out', opts ?? {}),

        getSession: (): Promise<GetSessionResult> => ipcRenderer.invoke('auth:get-session'),

        onSessionInvalidated: (
            callback: (payload: SessionInvalidatedPayload) => void
        ): (() => void) => subscribe('auth:on-session-invalidated', callback),

        onSignedOut: (callback: () => void): (() => void) =>
            subscribe('auth:on-signed-out', callback),

        onSessionUpdated: (callback: (session: SessionSummary) => void): (() => void) =>
            subscribe('auth:on-session-updated', callback)
    },

    organizations: {
        list: (): Promise<ListOrganizationsResult> => ipcRenderer.invoke('organizations:list'),

        setActive: (organizationSlug: string | null): Promise<SetActiveOrganizationResult> =>
            ipcRenderer.invoke('organizations:set-active', { organizationSlug })
    },

    projects: {
        list: (organizationSlug: string): Promise<ListProjectsResult> =>
            ipcRenderer.invoke('projects:list', { organizationSlug })
    },

    tasks: {
        list: (organizationSlug: string): Promise<ListTasksResult> =>
            ipcRenderer.invoke('tasks:list', { organizationSlug }),

        localOverlay: (organizationSlug: string): Promise<TaskLocalOverlayEntry[]> =>
            ipcRenderer.invoke('tasks:local-overlay', { organizationSlug }),

        setPinned: (
            organizationSlug: string,
            taskId: number,
            pinned: boolean
        ): Promise<SetTaskPinnedResult> =>
            ipcRenderer.invoke('tasks:set-pinned', { organizationSlug, taskId, pinned }),

        create: (organizationSlug: string, draft: NewTaskDraft): Promise<CreateTaskResult> =>
            ipcRenderer.invoke('tasks:create', { organizationSlug, ...draft })
    },

    calendar: {
        listEvents: (): Promise<ListCalendarEventsResult> =>
            ipcRenderer.invoke('calendar:list-events'),

        createEventTask: (
            organizationSlug: string,
            eventId: string
        ): Promise<CreateEventTaskResult> =>
            ipcRenderer.invoke('calendar:create-event-task', { organizationSlug, eventId })
    },

    timebox: {
        create: (
            organizationSlug: string,
            taskId: number,
            draft: TimeboxDraft
        ): Promise<SaveTimeboxResult> =>
            ipcRenderer.invoke('timebox:create', { organizationSlug, taskId, ...draft }),

        update: (
            organizationSlug: string,
            taskId: number,
            draft: TimeboxDraft
        ): Promise<SaveTimeboxResult> =>
            ipcRenderer.invoke('timebox:update', { organizationSlug, taskId, ...draft }),

        remove: (organizationSlug: string, taskId: number): Promise<RemoveTimeboxResult> =>
            ipcRenderer.invoke('timebox:remove', { organizationSlug, taskId }),

        onAlert: (callback: (alert: TimeboxAlert) => void): (() => void) =>
            subscribe('timebox:on-alert', callback)
    },

    trackReminder: {
        getSettings: (): Promise<TrackReminderSettingsResult> =>
            ipcRenderer.invoke('track-reminder:get-settings'),

        setEnabled: (enabled: boolean): Promise<TrackReminderSettingsResult> =>
            ipcRenderer.invoke('track-reminder:set-enabled', { enabled }),

        setFirstReminderMinutes: (minutes: number): Promise<TrackReminderSettingsResult> =>
            ipcRenderer.invoke('track-reminder:set-first-reminder-minutes', { minutes }),

        onSettingsChanged: (callback: (settings: TrackReminderSettings) => void): (() => void) =>
            subscribe('track-reminder:on-settings-changed', callback)
    },

    timeSummary: {
        get: (organizationSlug: string): Promise<GetTimeSummaryResult> =>
            ipcRenderer.invoke('time-summary:get', { organizationSlug })
    },

    targetHours: {
        getDailyGoal: (organizationSlug: string): Promise<GetDailyGoalResult> =>
            ipcRenderer.invoke('target-hours:get-daily-goal', { organizationSlug })
    },

    timezone: {
        getState: (organizationSlug: string): Promise<TimezoneResult> =>
            ipcRenderer.invoke('timezone:get-state', { organizationSlug }),

        set: (organizationSlug: string, timezone: string | null): Promise<TimezoneResult> =>
            ipcRenderer.invoke('timezone:set', { organizationSlug, timezone }),

        getEffective: (): Promise<string | null> => ipcRenderer.invoke('timezone:get-effective'),

        onChanged: (callback: (timezone: string | null) => void): (() => void) =>
            subscribe('timezone:on-changed', callback)
    },

    timeEntries: {
        list: (organizationSlug: string): Promise<ListTimeEntriesResult> =>
            ipcRenderer.invoke('time-entries:list', { organizationSlug }),

        openProject: (organizationSlug: string, projectId: number): Promise<void> =>
            ipcRenderer.invoke('time-entries:open-project', { organizationSlug, projectId })
    },

    tracking: {
        getState: (): Promise<TrackingResult> => ipcRenderer.invoke('tracking:get-state'),

        start: (input: StartTrackingInput): Promise<TrackingResult> =>
            ipcRenderer.invoke('tracking:start', input),

        pause: (): Promise<TrackingResult> => ipcRenderer.invoke('tracking:pause'),

        resume: (): Promise<TrackingResult> => ipcRenderer.invoke('tracking:resume'),

        stop: (): Promise<TrackingResult> => ipcRenderer.invoke('tracking:stop'),

        switchTask: (input: StartTrackingInput): Promise<TrackingResult> =>
            ipcRenderer.invoke('tracking:switch', input),

        onStateChanged: (callback: (snapshot: TrackingSnapshot | null) => void): (() => void) =>
            subscribe('tracking:on-state-changed', callback),

        onProjectArchived: (callback: () => void): (() => void) =>
            subscribe('tracking:on-project-archived', () => callback())
    },

    idle: {
        getPrompt: (): Promise<GetIdlePromptResult> => ipcRenderer.invoke('idle:get-prompt'),

        working: (episodeId: string): Promise<IdleResult> =>
            ipcRenderer.invoke('idle:working', { episodeId }),

        notWorking: (episodeId: string): Promise<IdleResult> =>
            ipcRenderer.invoke('idle:not-working', { episodeId }),

        dismiss: (episodeId: string): Promise<IdleResult> =>
            ipcRenderer.invoke('idle:dismiss', { episodeId }),

        onPromptChanged: (callback: (prompt: IdlePrompt | null) => void): (() => void) =>
            subscribe('idle:on-prompt-changed', callback)
    },

    screenshot: {
        onCaptureWarning: (callback: (warning: ScreenshotWarning | null) => void): (() => void) =>
            subscribe('screenshot:on-capture-warning', callback)
    },

    permissions: {
        getScreenRecordingStatus: (): Promise<ScreenRecordingStatus> =>
            ipcRenderer.invoke('permissions:get-screen-recording-status'),

        openScreenRecordingSettings: (): Promise<void> =>
            ipcRenderer.invoke('permissions:open-screen-recording-settings')
    },

    sync: {
        getStatus: (): Promise<SyncStatus> => ipcRenderer.invoke('sync:get-status'),

        recheck: (): Promise<void> => ipcRenderer.invoke('sync:recheck'),

        onStateChanged: (callback: (status: SyncStatus) => void): (() => void) =>
            subscribe('sync:on-state-changed', callback)
    },

    gitRemotes: {
        getStatus: (): Promise<GitRemotesStatus> => ipcRenderer.invoke('git-remotes:get-status'),

        onStatusChanged: (callback: (status: GitRemotesStatus) => void): (() => void) =>
            subscribe('git-remotes:on-status-changed', callback),

        openPrivacySettings: (): Promise<void> =>
            ipcRenderer.invoke('git-remotes:open-privacy-settings')
    },

    clock: {
        getNow: (): Promise<ClockNow> => ipcRenderer.invoke('clock:get-now'),

        onChanged: (callback: () => void): (() => void) =>
            subscribe('clock:on-changed', () => callback())
    },

    timeData: {
        onChanged: (callback: (change: TimeDataChange) => void): (() => void) =>
            subscribe('time-data:on-changed', callback)
    },

    alerts: {
        onOpenTask: (callback: (input: OpenTaskInput) => void): (() => void) =>
            subscribe('alerts:open-task', callback)
    },

    tray: {
        getMenuState: (): Promise<TrayMenuState> => ipcRenderer.invoke('tray:get-menu-state'),

        onMenuState: (callback: (state: TrayMenuState) => void): (() => void) =>
            subscribe('tray:on-menu-state', callback),

        onShown: (callback: () => void): (() => void) =>
            subscribe('tray:on-shown', () => callback()),

        signOut: (): Promise<void> => ipcRenderer.invoke('tray:sign-out'),

        quit: (): Promise<void> => ipcRenderer.invoke('tray:quit'),

        setHeight: (height: number): Promise<void> =>
            ipcRenderer.invoke('tray:set-height', { height }),

        openWindow: (): Promise<void> => ipcRenderer.invoke('tray:open-window'),

        dismiss: (): Promise<void> => ipcRenderer.invoke('tray:dismiss')
    },

    webApp: {
        openTimeEdit: (input: WebAppOpenTimeEditInput): Promise<WebAppOpenResult> =>
            ipcRenderer.invoke('webApp:open-time-edit', input),

        openIntegrations: (organizationSlug: string): Promise<WebAppOpenResult> =>
            ipcRenderer.invoke('webApp:open-integrations', { organizationSlug })
    }
});
