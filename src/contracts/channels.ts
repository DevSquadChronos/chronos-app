/**
 * Single source of truth for IPC channel names, shared by the main-process
 * handlers (`ipcMain.handle`/`webContents.send`) and the preload bridge
 * (`ipcRenderer.invoke`/`ipcRenderer.on`). Keeping both sides pinned to the
 * same constant turns a channel-name typo into a compile error instead of a
 * silent runtime mismatch.
 */
export const IPC_CHANNELS = {
    app: {
        info: 'app:info'
    },
    auth: {
        signInWithPassword: 'auth:sign-in-with-password',
        signInWithGoogle: 'auth:sign-in-with-google',
        signOut: 'auth:sign-out',
        getSession: 'auth:get-session',
        onSessionInvalidated: 'auth:on-session-invalidated'
    },
    organizations: {
        list: 'organizations:list'
    },
    tasks: {
        list: 'tasks:list'
    },
    timeSummary: {
        get: 'time-summary:get'
    },
    timeEntries: {
        list: 'time-entries:list',
        openProject: 'time-entries:open-project'
    },
    tracking: {
        getState: 'tracking:get-state',
        start: 'tracking:start',
        pause: 'tracking:pause',
        resume: 'tracking:resume',
        switchTask: 'tracking:switch',
        onStateChanged: 'tracking:on-state-changed'
    },
    idle: {
        getPrompt: 'idle:get-prompt',
        working: 'idle:working',
        notWorking: 'idle:not-working',
        onPromptChanged: 'idle:on-prompt-changed'
    },
    screenshot: {
        onCaptureWarning: 'screenshot:on-capture-warning'
    },
    permissions: {
        getScreenRecordingStatus: 'permissions:get-screen-recording-status',
        openScreenRecordingSettings: 'permissions:open-screen-recording-settings'
    },
    sync: {
        getStatus: 'sync:get-status',
        onStateChanged: 'sync:on-state-changed'
    },
    webApp: {
        openTimeEdit: 'webApp:open-time-edit',
        openTaskCreate: 'webApp:open-task-create'
    }
} as const;
