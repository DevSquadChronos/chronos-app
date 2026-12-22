import { mkdirSync, rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TRACKING_STATUS } from '@/contracts/tracking';

const DB_DIR = '/tmp/chronos-app-test-main';
const handlers: Record<string, (...args: unknown[]) => unknown> = {};
const appEvents: Record<string, (...args: unknown[]) => unknown> = {};
const windowGetters = new Map<string, () => unknown>();

const pauseTracking = vi.fn();
const checkpointNow = vi.fn();
const syncOnQuit = vi.fn();
const initTray = vi.fn();
const installAppMenu = vi.fn();
const showAboutWindow = vi.fn();
const destroyTray = vi.fn();
const startHeartbeat = vi.fn();
const flushUsbQueue = vi.fn();
const stopMonitoring = vi.fn();
const refreshAndReconcileMonitoring = vi.fn();
const flushGitRemoteQueue = vi.fn();
const flushSuspiciousActivityQueue = vi.fn();
const refreshDailyBaseline = vi.fn();
const reconcileTrackedPeriods = vi.fn();
const configureLiveUpdates = vi.fn();
const configureTimerCommands = vi.fn();
const runTimerCommand = vi.fn();
const catchUpTimerCommands = vi.fn();
const reconcileLiveConnection = vi.fn();
const checkConnectivity = vi.fn();
const retryControlQueue = vi.fn();
const retryScreenshots = vi.fn();
const retryActivityReports = vi.fn();
const retryTimeReports = vi.fn();
let heartbeatTick: (() => Promise<void>) | null = null;
const takePendingIdleInstant = vi.fn();
const applyPersistedIdleEpisode = vi.fn();
const restoreTracking = vi.fn();
const readSession = vi.fn();
const configureTrackReminder = vi.fn();
const startTrackReminder = vi.fn();
const stopTrackReminder = vi.fn();
const getSnapshot = vi.fn();
const pauseTrackedSession = vi.fn();
const startTrackedTask = vi.fn();
const switchTrackedTask = vi.fn();
const getScreenRecordingStatus = vi.fn();
const resumeTrackedSession = vi.fn();
const syncRestoredTracking = vi.fn();
const addTrackingStateListener = vi.fn();
const revalidateSessionOnResume = vi.fn();
const emitSessionInvalidated = vi.fn();
const emitOpenTask = vi.fn();
const emitTimeboxAlert = vi.fn();
const showAlertNotification = vi.fn();
const showTimeboxNotification = vi.fn();
const configureAlertNotifications = vi.fn();
const handleSecondInstanceArgv = vi.fn();
const openDashboard = vi.fn();
const refreshTrayTitle = vi.fn();
const setTimeboxChangedListener = vi.fn();
const setTimeboxesReplacedListener = vi.fn();
const configureTimeboxMonitor = vi.fn();
const reevaluateTimeboxes = vi.fn();
const handleTimezoneChange = vi.fn();
const emitTimezoneChanged = vi.fn();
const loadEffectiveTimezone = vi.fn();
const setEffectiveTimezoneListener = vi.fn();
const recordTimeboxShown = vi.fn();
const setMainWindowProvider = vi.fn();
const setIdleWindowProvider = vi.fn();

type LiveUpdatesCallbacks = {
    onChanged: (organizationSlug: string | null) => void;
    onAlertNotification: (payload: unknown) => void;
    onSessionInvalid: () => void;
    onTimerCommand: (command: unknown) => void;
    onSubscribed: () => void;
};

type TimerCommandConfig = {
    withSession: (
        read: (token: string) => Promise<unknown>
    ) => Promise<{ ok: boolean; value?: unknown }>;
    startTrackedTask: (input: unknown) => unknown;
    switchTrackedTask: (input: unknown) => unknown;
    pauseTrackedSession: () => unknown;
    resumeTrackedSession: () => unknown;
    canTrack: () => boolean;
};

type TimeboxMonitorConfig = {
    notify: (alert: unknown) => void;
    emitAlert: (alert: unknown) => void;
    pause: () => boolean;
    report: (organizationSlug: string, taskId: number, kind: string) => Promise<unknown>;
};

type TimeboxNotificationHandlers = {
    onPause: (taskId: number) => void;
    onResume: (taskId: number) => void;
    onOpen: () => void;
};

function captureWindow(name: string) {
    return (_ipc: unknown, getWindow: () => unknown) => {
        windowGetters.set(name, getWindow);
    };
}

vi.mock('@/main/services/idle', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/idle')>(
        '../../src/main/services/idle'
    );

    return {
        ...actual,
        takePendingIdleInstant: (...args: unknown[]) => takePendingIdleInstant(...args),
        applyPersistedIdleEpisode: (...args: unknown[]) => applyPersistedIdleEpisode(...args),
        setIdleWindowProvider: (...args: unknown[]) => setIdleWindowProvider(...args)
    };
});

vi.mock('@/main/services/track-reminder', () => ({
    configureTrackReminder: (...args: unknown[]) => configureTrackReminder(...args),
    startTrackReminder: (...args: unknown[]) => startTrackReminder(...args),
    stopTrackReminder: (...args: unknown[]) => stopTrackReminder(...args),
    noteTrackReminderTracking: vi.fn(),
    forgetTrackReminderState: vi.fn()
}));

vi.mock('@/main/services/storage', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/storage')>(
        '../../src/main/services/storage'
    );

    return { ...actual, readSession: (...args: unknown[]) => readSession(...args) };
});

vi.mock('@/main/native/app-menu', () => ({
    installAppMenu: (...args: unknown[]) => installAppMenu(...args)
}));

vi.mock('@/main/native/about/window', () => ({
    showAboutWindow: (...args: unknown[]) => showAboutWindow(...args)
}));

vi.mock('@/main/native/tray', () => ({
    initTray: (...args: unknown[]) => initTray(...args),
    destroyTray: (...args: unknown[]) => destroyTray(...args),
    refreshDailyBaseline: (...args: unknown[]) => refreshDailyBaseline(...args),
    getPopupWebContents: () => null,
    refreshTrayTitle: (...args: unknown[]) => refreshTrayTitle(...args),
    handleTimezoneChange: (...args: unknown[]) => handleTimezoneChange(...args)
}));

vi.mock('@/main/ipc/timezone-events', () => ({
    emitTimezoneChanged: (...args: unknown[]) => emitTimezoneChanged(...args)
}));

vi.mock('@/main/services/effective-timezone', () => ({
    loadEffectiveTimezone: (...args: unknown[]) => loadEffectiveTimezone(...args),
    setEffectiveTimezoneListener: (...args: unknown[]) => setEffectiveTimezoneListener(...args),
    applyEffectiveTimezone: vi.fn(),
    getEffectiveTimezone: vi.fn(),
    clearEffectiveTimezone: vi.fn()
}));

vi.mock('@/main/native/notifications', async () => {
    const actual = await vi.importActual<typeof import('@/main/native/notifications')>(
        '../../src/main/native/notifications'
    );

    return {
        ...actual,
        configureAlertNotifications: (...args: unknown[]) => configureAlertNotifications(...args),
        showAlertNotification: (...args: unknown[]) => showAlertNotification(...args),
        showTimeboxNotification: (...args: unknown[]) => showTimeboxNotification(...args)
    };
});

vi.mock('@/main/services/chronos-sso', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/chronos-sso')>(
        '../../src/main/services/chronos-sso'
    );

    return {
        ...actual,
        handleSecondInstanceArgv: (...args: unknown[]) => handleSecondInstanceArgv(...args)
    };
});

vi.mock('@/main/services/webapp', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/webapp')>(
        '../../src/main/services/webapp'
    );

    return { ...actual, openDashboard: (...args: unknown[]) => openDashboard(...args) };
});

vi.mock('@/main/services/timebox', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/timebox')>(
        '../../src/main/services/timebox'
    );

    return {
        ...actual,
        setTimeboxChangedListener: (...args: unknown[]) => setTimeboxChangedListener(...args)
    };
});

vi.mock('@/main/services/timebox/cache', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/timebox/cache')>(
        '../../src/main/services/timebox/cache'
    );

    return {
        ...actual,
        setTimeboxesReplacedListener: (...args: unknown[]) => setTimeboxesReplacedListener(...args)
    };
});

vi.mock('@/main/services/timebox/monitor', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/timebox/monitor')>(
        '../../src/main/services/timebox/monitor'
    );

    return {
        ...actual,
        configureTimeboxMonitor: (...args: unknown[]) => configureTimeboxMonitor(...args),
        reevaluate: (...args: unknown[]) => reevaluateTimeboxes(...args)
    };
});

vi.mock('@/main/services/timebox/api', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/timebox/api')>(
        '../../src/main/services/timebox/api'
    );

    return {
        ...actual,
        recordTimeboxShown: (...args: unknown[]) => recordTimeboxShown(...args)
    };
});

vi.mock('@/main/ipc/alerts-events', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/alerts-events')>(
        '../../src/main/ipc/alerts-events'
    );

    return { ...actual, emitOpenTask: (...args: unknown[]) => emitOpenTask(...args) };
});

vi.mock('@/main/ipc/timebox-events', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/timebox-events')>(
        '../../src/main/ipc/timebox-events'
    );

    return { ...actual, emitTimeboxAlert: (...args: unknown[]) => emitTimeboxAlert(...args) };
});

vi.mock('@/main/ipc/auth-events', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/auth-events')>(
        '../../src/main/ipc/auth-events'
    );

    return {
        ...actual,
        emitSessionInvalidated: (...args: unknown[]) => emitSessionInvalidated(...args)
    };
});

vi.mock('@/main/ipc/tracking-events', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/tracking-events')>(
        '../../src/main/ipc/tracking-events'
    );

    return {
        ...actual,
        addTrackingStateListener: (...args: unknown[]) => addTrackingStateListener(...args)
    };
});

vi.mock('@/main/ipc/auth', async () => {
    const actual =
        await vi.importActual<typeof import('@/main/ipc/auth')>('../../src/main/ipc/auth');

    return {
        ...actual,
        registerAuthHandlers: captureWindow('auth'),
        revalidateSessionOnResume: (...args: unknown[]) => revalidateSessionOnResume(...args)
    };
});

vi.mock('@/main/ipc/organizations', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/organizations')>(
        '../../src/main/ipc/organizations'
    );

    return { ...actual, registerOrganizationHandlers: captureWindow('organizations') };
});

vi.mock('@/main/ipc/tasks', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/tasks')>(
        '../../src/main/ipc/tasks'
    );

    return { ...actual, registerTaskHandlers: captureWindow('tasks') };
});

vi.mock('@/main/ipc/projects', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/projects')>(
        '../../src/main/ipc/projects'
    );

    return { ...actual, registerProjectHandlers: captureWindow('projects') };
});

vi.mock('@/main/ipc/timebox', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/timebox')>(
        '../../src/main/ipc/timebox'
    );

    return { ...actual, registerTimeboxHandlers: captureWindow('timebox') };
});

vi.mock('@/main/ipc/time-summary', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/time-summary')>(
        '../../src/main/ipc/time-summary'
    );

    return { ...actual, registerTimeSummaryHandlers: captureWindow('timeSummary') };
});

vi.mock('@/main/ipc/time-entries', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/time-entries')>(
        '../../src/main/ipc/time-entries'
    );

    return { ...actual, registerTimeEntriesHandlers: captureWindow('timeEntries') };
});

vi.mock('@/main/ipc/webapp', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/webapp')>(
        '../../src/main/ipc/webapp'
    );

    return { ...actual, registerWebAppHandlers: captureWindow('webapp') };
});

vi.mock('@/main/ipc/git-remotes', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/git-remotes')>(
        '../../src/main/ipc/git-remotes'
    );

    return { ...actual, registerGitRemotesHandlers: captureWindow('gitRemotes') };
});

vi.mock('@/main/services/sync/control-queue', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/sync/control-queue')>(
        '../../src/main/services/sync/control-queue'
    );

    return { ...actual, retryPending: (...args: unknown[]) => retryControlQueue(...args) };
});

vi.mock('@/main/services/sync/heartbeat', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/sync/heartbeat')>(
        '../../src/main/services/sync/heartbeat'
    );

    return {
        ...actual,
        checkConnectivity: (...args: unknown[]) => checkConnectivity(...args),
        startHeartbeat: (onTick: () => Promise<void>, intervalMs: number) => {
            heartbeatTick = onTick;

            return startHeartbeat(onTick, intervalMs);
        }
    };
});

vi.mock('@/main/services/live-updates', () => ({
    configureLiveUpdates: (...args: unknown[]) => configureLiveUpdates(...args),
    reconcileLiveConnection: (...args: unknown[]) => reconcileLiveConnection(...args),
    stopLiveConnection: vi.fn()
}));

vi.mock('@/main/services/timer-commands', () => ({
    configureTimerCommands: (...args: unknown[]) => configureTimerCommands(...args),
    runTimerCommand: (...args: unknown[]) => runTimerCommand(...args),
    catchUpTimerCommands: (...args: unknown[]) => catchUpTimerCommands(...args)
}));

vi.mock('@/main/services/screenshot', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/screenshot')>(
        '../../src/main/services/screenshot'
    );

    return {
        ...actual,
        retryQueuedUploads: (...args: unknown[]) => retryScreenshots(...args),
        setMainWindowProvider: (...args: unknown[]) => setMainWindowProvider(...args)
    };
});

vi.mock('@/main/services/activity-report', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/activity-report')>(
        '../../src/main/services/activity-report'
    );

    return { ...actual, retryQueuedUploads: (...args: unknown[]) => retryActivityReports(...args) };
});

vi.mock('@/main/services/time-report', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/time-report')>(
        '../../src/main/services/time-report'
    );

    return { ...actual, retryQueuedUploads: (...args: unknown[]) => retryTimeReports(...args) };
});

vi.mock('@/main/services/usb/queue', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/usb/queue')>(
        '../../src/main/services/usb/queue'
    );

    return { ...actual, flushUsbQueue: (...args: unknown[]) => flushUsbQueue(...args) };
});

vi.mock('@/main/services/suspicious-activity/queue', async () => {
    const actual = await vi.importActual<
        typeof import('@/main/services/suspicious-activity/queue')
    >('../../src/main/services/suspicious-activity/queue');

    return {
        ...actual,
        flushSuspiciousActivityQueue: (...args: unknown[]) => flushSuspiciousActivityQueue(...args)
    };
});

vi.mock('@/main/services/git-remotes/queue', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/git-remotes/queue')>(
        '../../src/main/services/git-remotes/queue'
    );

    return {
        ...actual,
        flushGitRemoteQueue: (...args: unknown[]) => flushGitRemoteQueue(...args)
    };
});

vi.mock('@/main/services/monitoring', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/monitoring')>(
        '../../src/main/services/monitoring'
    );

    return {
        ...actual,
        stopMonitoring: (...args: unknown[]) => stopMonitoring(...args),
        refreshAndReconcileMonitoring: (...args: unknown[]) =>
            refreshAndReconcileMonitoring(...args)
    };
});

vi.mock('@/main/services/tracking', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/tracking')>(
        '../../src/main/services/tracking'
    );

    return {
        ...actual,
        pauseTracking: (...args: unknown[]) => pauseTracking(...args),
        checkpointNow: (...args: unknown[]) => checkpointNow(...args),
        restoreTracking: (...args: unknown[]) => restoreTracking(...args),
        getSnapshot: (...args: unknown[]) => getSnapshot(...args)
    };
});

vi.mock('@/main/services/permissions/screen-recording', async () => {
    const actual = await vi.importActual<
        typeof import('@/main/services/permissions/screen-recording')
    >('../../src/main/services/permissions/screen-recording');

    return {
        ...actual,
        getScreenRecordingStatus: (...args: unknown[]) => getScreenRecordingStatus(...args)
    };
});

vi.mock('@/main/ipc/tracking', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/tracking')>(
        '../../src/main/ipc/tracking'
    );

    return {
        ...actual,
        registerTrackingHandlers: captureWindow('tracking'),
        syncOnQuit: (...args: unknown[]) => syncOnQuit(...args),
        reconcileTrackedPeriods: (...args: unknown[]) => reconcileTrackedPeriods(...args),
        pauseTrackedSession: (...args: unknown[]) => pauseTrackedSession(...args),
        startTrackedTask: (...args: unknown[]) => startTrackedTask(...args),
        switchTrackedTask: (...args: unknown[]) => switchTrackedTask(...args),
        resumeTrackedSession: (...args: unknown[]) => resumeTrackedSession(...args),
        syncRestoredTracking: (...args: unknown[]) => syncRestoredTracking(...args)
    };
});

vi.mock('electron-updater', () => ({
    autoUpdater: {
        autoDownload: false,
        autoInstallOnAppQuit: true,
        on: vi.fn(),
        checkForUpdates: vi.fn().mockResolvedValue(undefined),
        quitAndInstall: vi.fn()
    }
}));

vi.mock('electron', () => ({
    app: {
        whenReady: vi.fn().mockResolvedValue(undefined),
        getName: vi.fn().mockReturnValue('Chronos'),
        getVersion: vi.fn().mockReturnValue('0.1.0'),
        getPath: vi.fn().mockReturnValue(DB_DIR),
        on: vi.fn((event: string, cb: (...args: unknown[]) => unknown) => {
            appEvents[event] = cb;
        }),
        quit: vi.fn(),
        exit: vi.fn(),
        focus: vi.fn(),
        requestSingleInstanceLock: vi.fn().mockReturnValue(true),
        isDefaultProtocolClient: vi.fn().mockReturnValue(false),
        setAsDefaultProtocolClient: vi.fn()
    },
    BrowserWindow: Object.assign(
        vi.fn().mockImplementation(function BrowserWindow() {
            return {
                once: vi.fn(),
                on: vi.fn(),
                isMinimized: vi.fn().mockReturnValue(false),
                isDestroyed: vi.fn().mockReturnValue(false),
                isVisible: vi.fn().mockReturnValue(false),
                restore: vi.fn(),
                show: vi.fn(),
                moveTop: vi.fn(),
                focus: vi.fn(),
                loadURL: vi.fn().mockResolvedValue(undefined),
                loadFile: vi.fn().mockResolvedValue(undefined),
                webContents: {
                    openDevTools: vi.fn(),
                    setWindowOpenHandler: vi.fn(),
                    send: vi.fn(),
                    on: vi.fn(),
                    getURL: vi
                        .fn()
                        .mockReturnValue('file:///Applications/Chronos.app/app/index.html')
                }
            };
        }),
        { getAllWindows: vi.fn().mockReturnValue([]) }
    ),
    ipcMain: {
        handle: vi.fn((channel: string, cb: (...args: unknown[]) => unknown) => {
            handlers[channel] = cb;
        })
    },
    dialog: { showErrorBox: vi.fn() },
    powerMonitor: { on: vi.fn(), removeListener: vi.fn() },
    shell: {
        openExternal: vi.fn().mockResolvedValue(undefined)
    },
    safeStorage: {
        isEncryptionAvailable: vi.fn().mockReturnValue(false)
    }
}));

const originalPlatform = process.platform;
const originalNodeEnv = process.env.NODE_ENV;
const originalDevServerPort = process.env.DEV_SERVER_PORT;

function setPlatform(platform: NodeJS.Platform): void {
    Object.defineProperty(process, 'platform', { value: platform });
}

function restoreEnv(key: string, value: string | undefined): void {
    if (value === undefined) {
        delete process.env[key];
    } else {
        process.env[key] = value;
    }
}

async function flush(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
}

async function boot(): Promise<void> {
    await import('@/main/main.ts');
    await flush();
}

async function currentWindow() {
    const { BrowserWindow } = await import('electron');

    return vi.mocked(BrowserWindow).mock.results.at(-1)!.value;
}

async function bootWithTimeboxConfig(): Promise<TimeboxMonitorConfig> {
    await boot();

    return configureTimeboxMonitor.mock.calls[0][0] as TimeboxMonitorConfig;
}

describe('main', () => {
    beforeEach(async () => {
        vi.resetModules();

        const { app, BrowserWindow, powerMonitor } = await import('electron');
        vi.mocked(app.quit).mockClear();
        vi.mocked(app.focus).mockClear();
        vi.mocked(app.requestSingleInstanceLock).mockClear();
        vi.mocked(BrowserWindow).mockClear();
        vi.mocked(powerMonitor.on).mockClear();

        for (const key of Object.keys(handlers)) {
            delete handlers[key];
        }

        for (const key of Object.keys(appEvents)) {
            delete appEvents[key];
        }

        windowGetters.clear();

        pauseTracking.mockReset();
        checkpointNow.mockReset();
        syncOnQuit.mockReset();
        initTray.mockReset();
        installAppMenu.mockReset();
        showAboutWindow.mockReset();
        destroyTray.mockReset();
        startHeartbeat.mockReset();
        flushUsbQueue.mockReset().mockResolvedValue(undefined);
        stopMonitoring.mockReset();
        refreshAndReconcileMonitoring.mockReset().mockResolvedValue(undefined);
        flushGitRemoteQueue.mockReset().mockResolvedValue(undefined);
        flushSuspiciousActivityQueue.mockReset().mockResolvedValue(undefined);
        refreshDailyBaseline.mockReset();
        reconcileTrackedPeriods.mockReset();
        reconcileTrackedPeriods.mockResolvedValue(undefined);
        configureLiveUpdates.mockReset();
        configureTimerCommands.mockReset();
        runTimerCommand.mockReset();
        catchUpTimerCommands.mockReset();
        reconcileLiveConnection.mockReset();
        checkConnectivity.mockReset();
        checkConnectivity.mockResolvedValue(undefined);
        heartbeatTick = null;

        for (const retry of [
            retryControlQueue,
            retryScreenshots,
            retryActivityReports,
            retryTimeReports
        ]) {
            retry.mockReset();
            retry.mockResolvedValue(undefined);
        }

        takePendingIdleInstant.mockReset();
        takePendingIdleInstant.mockReturnValue(null);
        applyPersistedIdleEpisode.mockReset();
        restoreTracking.mockReset();
        restoreTracking.mockReturnValue(null);
        configureTrackReminder.mockReset();
        startTrackReminder.mockReset();
        stopTrackReminder.mockReset();
        readSession.mockReset();
        readSession.mockReturnValue(null);
        getSnapshot.mockReset();
        getSnapshot.mockReturnValue(null);
        pauseTrackedSession.mockReset();
        pauseTrackedSession.mockReturnValue({ ok: true });
        resumeTrackedSession.mockReset();
        syncRestoredTracking.mockReset();
        addTrackingStateListener.mockReset();
        revalidateSessionOnResume.mockReset();
        emitSessionInvalidated.mockReset();
        emitOpenTask.mockReset();
        emitTimeboxAlert.mockReset();
        showAlertNotification.mockReset();
        showTimeboxNotification.mockReset();
        configureAlertNotifications.mockReset();
        handleSecondInstanceArgv.mockReset();
        openDashboard.mockReset();
        refreshTrayTitle.mockReset();
        setTimeboxChangedListener.mockReset();
        setTimeboxesReplacedListener.mockReset();
        configureTimeboxMonitor.mockReset();
        reevaluateTimeboxes.mockReset();
        handleTimezoneChange.mockReset();
        emitTimezoneChanged.mockReset();
        loadEffectiveTimezone.mockReset();
        setEffectiveTimezoneListener.mockReset();
        recordTimeboxShown.mockReset();
        setMainWindowProvider.mockReset();
        setIdleWindowProvider.mockReset();

        mkdirSync(DB_DIR, { recursive: true });
    });

    afterEach(() => {
        for (const suffix of ['', '-wal', '-shm']) {
            rmSync(`${DB_DIR}/chronos.sqlite3${suffix}`, { force: true });
        }

        setPlatform(originalPlatform);
        restoreEnv('NODE_ENV', originalNodeEnv);
        restoreEnv('DEV_SERVER_PORT', originalDevServerPort);
        vi.restoreAllMocks();
    });

    describe('sync heartbeat', () => {
        it('retries the sessions before the data that depends on them', async () => {
            const order: string[] = [];
            retryControlQueue.mockImplementation(async () => {
                order.push('sessions:start');
                await new Promise((resolve) => setTimeout(resolve, 5));
                order.push('sessions:end');
            });
            retryScreenshots.mockImplementation(async () => void order.push('screenshots'));
            retryActivityReports.mockImplementation(async () => void order.push('activity'));
            retryTimeReports.mockImplementation(async () => void order.push('time'));

            await boot();
            await heartbeatTick!();

            expect(order.slice(0, 2)).toEqual(['sessions:start', 'sessions:end']);
            expect(order.slice(2).sort()).toEqual(['activity', 'screenshots', 'time']);
        });

        it('logs a failed monitoring refresh and still flushes the queues', async () => {
            const error = new Error('settings unavailable');
            refreshAndReconcileMonitoring.mockRejectedValueOnce(error);
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

            await boot();
            const onTick = startHeartbeat.mock.calls[0][0] as () => Promise<void>;
            await onTick();

            expect(consoleError).toHaveBeenCalledWith('[monitoring] setting refresh failed', error);
            expect(flushUsbQueue).toHaveBeenCalledTimes(1);
            expect(retryActivityReports).toHaveBeenCalledTimes(1);
        });
    });

    describe('single instance', () => {
        it('quits without listening for second launches when another instance holds the lock', async () => {
            setPlatform('linux');
            const { app } = await import('electron');
            vi.mocked(app.requestSingleInstanceLock).mockReturnValueOnce(false);

            await boot();

            expect(app.requestSingleInstanceLock).toHaveBeenCalledTimes(1);
            expect(app.quit).toHaveBeenCalledTimes(1);
            expect(appEvents['second-instance']).toBeUndefined();
        });

        it('asks for the single-instance lock on platforms other than macOS', async () => {
            setPlatform('linux');
            const { app } = await import('electron');

            await boot();

            expect(app.requestSingleInstanceLock).toHaveBeenCalledTimes(1);
            expect(app.quit).not.toHaveBeenCalled();
        });

        it('hands a second launch to the deep-link handler and focuses the main window', async () => {
            await boot();
            const mainWindow = await currentWindow();
            const argv = ['Chronos', 'chronos-app://auth/callback?code=abc'];

            appEvents['second-instance']({}, argv);

            expect(handleSecondInstanceArgv).toHaveBeenCalledWith(argv);
            expect(mainWindow.restore).not.toHaveBeenCalled();
            expect(mainWindow.focus).toHaveBeenCalledTimes(1);
        });

        it('restores a minimized main window before focusing it on a second launch', async () => {
            await boot();
            const mainWindow = await currentWindow();
            mainWindow.isMinimized.mockReturnValue(true);

            appEvents['second-instance']({}, ['Chronos']);

            expect(mainWindow.restore).toHaveBeenCalledTimes(1);
            expect(mainWindow.focus).toHaveBeenCalledTimes(1);
        });

        it('still handles a second launch before the main window exists', async () => {
            const { app, BrowserWindow } = await import('electron');
            vi.mocked(app.whenReady).mockReturnValueOnce(new Promise(() => undefined));
            await import('@/main/main.ts');
            const argv = ['Chronos'];

            appEvents['second-instance']({}, argv);

            expect(handleSecondInstanceArgv).toHaveBeenCalledWith(argv);
            expect(vi.mocked(BrowserWindow)).not.toHaveBeenCalled();
        });
    });

    describe('main window', () => {
        it('loads the dev server with detached DevTools in development', async () => {
            process.env.NODE_ENV = 'development';
            process.env.DEV_SERVER_PORT = '5180';

            await boot();
            const mainWindow = await currentWindow();

            expect(mainWindow.loadURL).toHaveBeenCalledWith('http://localhost:5180');
            expect(mainWindow.webContents.openDevTools).toHaveBeenCalledWith({ mode: 'detach' });
            expect(mainWindow.loadFile).not.toHaveBeenCalled();
        });

        it('loads the packaged app page outside development', async () => {
            process.env.NODE_ENV = 'production';

            await boot();
            const mainWindow = await currentWindow();

            expect(mainWindow.loadFile).toHaveBeenCalledWith(
                expect.stringMatching(/app\/index\.html$/)
            );
            expect(mainWindow.loadURL).not.toHaveBeenCalled();
        });

        it.each([
            ['development', 'loadURL'],
            ['production', 'loadFile']
        ] as const)(
            'logs a failed page load in %s instead of leaving it unhandled',
            async (env, method) => {
                process.env.NODE_ENV = env;
                const { BrowserWindow } = await import('electron');
                const error = new Error('ERR_FILE_NOT_FOUND');
                const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
                const create = vi.mocked(BrowserWindow).getMockImplementation()!;
                vi.mocked(BrowserWindow).mockImplementationOnce(function (this: unknown, ...args) {
                    const win = create.apply(this, args);
                    win[method] = vi.fn().mockRejectedValue(error);

                    return win;
                });

                await boot();

                expect(errorSpy).toHaveBeenCalledWith('[window] load failed', error);
                errorSpy.mockRestore();
            }
        );

        it('denies every window.open request', async () => {
            await boot();
            const mainWindow = await currentWindow();

            const [handler] = mainWindow.webContents.setWindowOpenHandler.mock.calls[0];

            expect(handler()).toEqual({ action: 'deny' });
        });

        it('shows the window once its content is ready', async () => {
            await boot();
            const mainWindow = await currentWindow();
            const [, onReady] = mainWindow.once.mock.calls.find(
                ([event]: [string]) => event === 'ready-to-show'
            );

            onReady();

            expect(mainWindow.show).toHaveBeenCalledTimes(1);
        });

        it('revalidates the session when the main window regains focus', async () => {
            await boot();
            const mainWindow = await currentWindow();
            const [, onFocus] = mainWindow.on.mock.calls.find(
                ([event]: [string]) => event === 'focus'
            );

            onFocus();

            expect(revalidateSessionOnResume).toHaveBeenCalledWith(mainWindow);
        });

        it('hands every IPC registration a getter for the live main window', async () => {
            await boot();
            const mainWindow = await currentWindow();

            expect(windowGetters.size).toBe(10);

            for (const getWindow of windowGetters.values()) {
                expect(getWindow()).toBe(mainWindow);
            }
        });

        it('gives the Tray and the restored tracking a getter for the live main window', async () => {
            readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });

            await boot();
            const mainWindow = await currentWindow();

            expect(initTray.mock.calls[0][0]()).toBe(mainWindow);
            expect(syncRestoredTracking.mock.calls[0][0]()).toBe(mainWindow);
        });

        it('gives the reconciliation after a live change a getter for the live main window', async () => {
            await boot();
            const mainWindow = await currentWindow();
            const { onChanged } = configureLiveUpdates.mock.calls[0][0] as LiveUpdatesCallbacks;

            onChanged('atlas-labs');

            expect(reconcileTrackedPeriods.mock.calls[0][0]()).toBe(mainWindow);
        });

        it('hands the screenshot and idle services a getter for the live main window', async () => {
            await boot();
            const mainWindow = await currentWindow();

            expect(setMainWindowProvider.mock.calls[0][0]()).toBe(mainWindow);
            expect(setIdleWindowProvider.mock.calls[0][0]()).toBe(mainWindow);
        });

        it('restores a minimized window when the Dock icon is clicked', async () => {
            await boot();
            const mainWindow = await currentWindow();
            mainWindow.isMinimized.mockReturnValue(true);

            appEvents['activate']({}, false);

            expect(mainWindow.restore).toHaveBeenCalledTimes(1);
            expect(mainWindow.show).toHaveBeenCalledTimes(1);
        });

        it('uses the native title bar on Windows and Linux', async () => {
            setPlatform('linux');
            const { BrowserWindow } = await import('electron');

            await boot();

            expect(vi.mocked(BrowserWindow).mock.calls[0][0]).toMatchObject({
                titleBarStyle: 'default'
            });
        });

        it('uses the inset title bar on macOS', async () => {
            setPlatform('darwin');
            const { BrowserWindow } = await import('electron');

            await boot();

            expect(vi.mocked(BrowserWindow).mock.calls[0][0]).toMatchObject({
                titleBarStyle: 'hiddenInset'
            });
        });

        it('brings the window forward without stealing focus off macOS', async () => {
            setPlatform('linux');
            const { app } = await import('electron');
            await boot();
            const mainWindow = await currentWindow();

            initTray.mock.calls[0][1]();

            expect(mainWindow.show).toHaveBeenCalledTimes(1);
            expect(app.focus).not.toHaveBeenCalled();
        });
    });

    describe('startup failure', () => {
        it('logs the error, tells the user and exits when startup throws', async () => {
            const { app, dialog } = await import('electron');
            const error = new Error('db locked');
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
            vi.mocked(app.exit).mockClear();
            vi.mocked(dialog.showErrorBox).mockClear();
            configureTimeboxMonitor.mockImplementationOnce(() => {
                throw error;
            });

            await boot();

            expect(errorSpy).toHaveBeenCalledWith('[startup] failed', error);
            expect(dialog.showErrorBox).toHaveBeenCalledWith(
                'Chronos could not start',
                'Something went wrong while starting Chronos. Open it again, and contact support if it keeps happening.'
            );
            expect(app.exit).toHaveBeenCalledWith(1);
            errorSpy.mockRestore();
        });

        it('stops what startup already started before exiting, without touching tracking', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
            configureTimeboxMonitor.mockImplementationOnce(() => {
                throw new Error('db locked');
            });

            await boot();

            expect(destroyTray).toHaveBeenCalledTimes(1);
            expect(stopMonitoring).toHaveBeenCalledTimes(1);
            expect(stopTrackReminder).toHaveBeenCalledTimes(1);
            expect(pauseTracking).not.toHaveBeenCalled();
            expect(syncOnQuit).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });

        it('still exits when stopping the started services throws', async () => {
            const { app, dialog } = await import('electron');
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
            vi.mocked(app.exit).mockClear();
            vi.mocked(dialog.showErrorBox).mockClear();
            configureTimeboxMonitor.mockImplementationOnce(() => {
                throw new Error('db locked');
            });
            destroyTray.mockImplementationOnce(() => {
                throw new Error('tray gone');
            });

            await boot();

            expect(errorSpy).toHaveBeenCalledWith('[startup] cleanup failed', expect.any(Error));
            expect(dialog.showErrorBox).toHaveBeenCalledTimes(1);
            expect(app.exit).toHaveBeenCalledWith(1);
            errorSpy.mockRestore();
        });

        it('neither shows the error nor exits when startup succeeds', async () => {
            const { app, dialog } = await import('electron');
            vi.mocked(app.exit).mockClear();
            vi.mocked(dialog.showErrorBox).mockClear();

            await boot();

            expect(dialog.showErrorBox).not.toHaveBeenCalled();
            expect(app.exit).not.toHaveBeenCalled();
        });
    });

    describe('app lifecycle', () => {
        it('quits when the last window closes off macOS', async () => {
            setPlatform('linux');
            const { app } = await import('electron');
            await boot();

            appEvents['window-all-closed']();

            expect(app.quit).toHaveBeenCalledTimes(1);
        });

        it('keeps the app running when the last window closes on macOS', async () => {
            setPlatform('darwin');
            const { app } = await import('electron');
            await boot();

            appEvents['window-all-closed']();

            expect(app.quit).not.toHaveBeenCalled();
        });

        it('shows the Chronos dashboard for the organization of a task alert', async () => {
            await boot();

            const { onOpenChronos } = configureAlertNotifications.mock.calls[0][0] as {
                onOpenChronos: (organizationSlug: string) => void;
            };
            onOpenChronos('atlas-labs');

            expect(openDashboard).toHaveBeenCalledWith('atlas-labs');
        });

        it('brings the window forward and opens the task named by an alert', async () => {
            await boot();
            const mainWindow = await currentWindow();
            const { onOpenTask } = configureAlertNotifications.mock.calls[0][0] as {
                onOpenTask: (input: unknown) => void;
            };
            const input = { organizationSlug: 'atlas-labs', taskId: 7 };

            onOpenTask(input);

            expect(mainWindow.show).toHaveBeenCalledTimes(1);
            expect(emitOpenTask).toHaveBeenCalledWith(mainWindow, input);
        });

        it('shows the alert notifications pushed by live updates', async () => {
            await boot();
            const { onAlertNotification } = configureLiveUpdates.mock
                .calls[0][0] as LiveUpdatesCallbacks;
            const payload = { id: 'alert-1' };

            onAlertNotification(payload);

            expect(showAlertNotification).toHaveBeenCalledWith(payload);
        });

        it('runs timer commands pushed by live updates and catches up once subscribed', async () => {
            await boot();
            const { onTimerCommand, onSubscribed } = configureLiveUpdates.mock
                .calls[0][0] as LiveUpdatesCallbacks;
            const command = { id: 5, action: 'pause' };

            onTimerCommand(command);
            onSubscribed();

            expect(runTimerCommand).toHaveBeenCalledWith(command);
            expect(catchUpTimerCommands).toHaveBeenCalledTimes(1);
        });

        it('gives timer commands the tracking actions bound to the main window', async () => {
            await boot();
            const mainWindow = await currentWindow();
            const config = configureTimerCommands.mock.calls[0][0] as TimerCommandConfig;

            const input = { organizationSlug: 'acme', taskId: 42 };

            readSession.mockReturnValue({ token: 'desktop-token', userId: '7' });
            config.startTrackedTask(input);
            config.switchTrackedTask(input);
            config.pauseTrackedSession();
            config.resumeTrackedSession();

            expect(startTrackedTask).toHaveBeenCalledWith(input, expect.any(Function));
            expect(switchTrackedTask).toHaveBeenCalledWith(input, expect.any(Function));
            expect(startTrackedTask.mock.calls.at(-1)![1]()).toBe(mainWindow);
            expect(switchTrackedTask.mock.calls.at(-1)![1]()).toBe(mainWindow);
            expect(pauseTrackedSession.mock.calls.at(-1)![0]()).toBe(mainWindow);
            expect(resumeTrackedSession.mock.calls.at(-1)![0]()).toBe(mainWindow);

            const read = vi.fn(async (token: string) => ({ ok: true, value: token }));

            await expect(config.withSession(read)).resolves.toEqual({
                ok: true,
                value: 'desktop-token'
            });

            getScreenRecordingStatus.mockReturnValue('granted');

            expect(config.canTrack()).toBe(true);

            getScreenRecordingStatus.mockReturnValue('denied');

            expect(config.canTrack()).toBe(false);
        });

        it('tells the main window when live updates report an invalid session', async () => {
            await boot();
            const mainWindow = await currentWindow();
            const { onSessionInvalid } = configureLiveUpdates.mock
                .calls[0][0] as LiveUpdatesCallbacks;

            onSessionInvalid();

            expect(emitSessionInvalidated).toHaveBeenCalledWith(mainWindow);
        });

        it('loads the last known timezone before restoring anything', async () => {
            await boot();

            expect(loadEffectiveTimezone).toHaveBeenCalledTimes(1);
            expect(loadEffectiveTimezone.mock.invocationCallOrder[0]).toBeLessThan(
                restoreTracking.mock.invocationCallOrder[0] ?? Infinity
            );
        });

        it('refreshes every day-based view when the effective timezone changes', async () => {
            await boot();
            const mainWindow = await currentWindow();
            const [onChange] = setEffectiveTimezoneListener.mock.calls[0] as [
                (timezone: string | null) => void
            ];

            onChange('Asia/Tokyo');

            expect(emitTimezoneChanged).toHaveBeenCalledWith(mainWindow, 'Asia/Tokyo');
            expect(handleTimezoneChange).toHaveBeenCalledTimes(1);
            expect(reevaluateTimeboxes).toHaveBeenCalledTimes(1);
            expect(mainWindow.webContents.send).toHaveBeenCalledWith('time-data:on-changed', {
                organizationSlug: null
            });
        });

        it('reevaluates the timeboxes when the machine wakes from sleep', async () => {
            const { powerMonitor } = await import('electron');
            await boot();
            const [, onResume] = vi
                .mocked(powerMonitor.on)
                .mock.calls.find(([event]: [string]) => event === 'resume')!;

            onResume();

            expect(reevaluateTimeboxes).toHaveBeenCalledTimes(1);
        });
    });

    describe('timeboxes', () => {
        it('pauses the running task from the notification Pause action', async () => {
            getSnapshot.mockReturnValue({ task: { id: 7 }, status: TRACKING_STATUS.RUNNING });
            const config = await bootWithTimeboxConfig();
            const mainWindow = await currentWindow();

            config.notify({ taskId: 7 });
            const handlers = showTimeboxNotification.mock
                .calls[0][1] as TimeboxNotificationHandlers;
            handlers.onPause(7);

            expect(pauseTrackedSession).toHaveBeenCalledWith(expect.any(Function), null);
            expect(pauseTrackedSession.mock.calls[0][0]()).toBe(mainWindow);
        });

        it('ignores the Pause action when the timer is not running that task', async () => {
            getSnapshot.mockReturnValue({ task: { id: 7 }, status: TRACKING_STATUS.PAUSED });
            const config = await bootWithTimeboxConfig();

            config.notify({ taskId: 7 });
            const handlers = showTimeboxNotification.mock
                .calls[0][1] as TimeboxNotificationHandlers;
            handlers.onPause(7);
            getSnapshot.mockReturnValue({ task: { id: 3 }, status: TRACKING_STATUS.RUNNING });
            handlers.onPause(7);

            expect(pauseTrackedSession).not.toHaveBeenCalled();
        });

        it('resumes the paused task from the notification Resume action', async () => {
            getSnapshot.mockReturnValue({ task: { id: 7 }, status: TRACKING_STATUS.PAUSED });
            const config = await bootWithTimeboxConfig();

            config.notify({ taskId: 7 });
            const handlers = showTimeboxNotification.mock
                .calls[0][1] as TimeboxNotificationHandlers;
            handlers.onResume(7);

            expect(resumeTrackedSession).toHaveBeenCalledWith(expect.any(Function));
        });

        it('ignores the Resume action when the timer is not paused on that task', async () => {
            getSnapshot.mockReturnValue({ task: { id: 7 }, status: TRACKING_STATUS.RUNNING });
            const config = await bootWithTimeboxConfig();

            config.notify({ taskId: 7 });
            const handlers = showTimeboxNotification.mock
                .calls[0][1] as TimeboxNotificationHandlers;
            handlers.onResume(7);

            expect(resumeTrackedSession).not.toHaveBeenCalled();
        });

        it('brings the main window forward from the notification Open action', async () => {
            const config = await bootWithTimeboxConfig();
            const mainWindow = await currentWindow();

            config.notify({ taskId: 7 });
            const handlers = showTimeboxNotification.mock
                .calls[0][1] as TimeboxNotificationHandlers;
            handlers.onOpen();

            expect(mainWindow.show).toHaveBeenCalledTimes(1);
        });

        it('emits the timebox alert to the main window', async () => {
            const config = await bootWithTimeboxConfig();
            const mainWindow = await currentWindow();
            const alert = { taskId: 7, kind: 'limit' };

            config.emitAlert(alert);

            expect(emitTimeboxAlert).toHaveBeenCalledWith(mainWindow, alert);
        });

        it('reports whether the monitor managed to pause the tracked session', async () => {
            const config = await bootWithTimeboxConfig();

            expect(config.pause()).toBe(true);

            pauseTrackedSession.mockReturnValueOnce({ ok: false });
            expect(config.pause()).toBe(false);
        });

        it('reports a shown timebox with the stored session token', async () => {
            readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
            recordTimeboxShown.mockResolvedValue('recorded');
            const config = await bootWithTimeboxConfig();

            const result = await config.report('atlas-labs', 7, 'limit');

            expect(result).toBe('recorded');
            expect(recordTimeboxShown).toHaveBeenCalledWith('token-123', 'atlas-labs', 7, 'limit');
        });

        it('reports the session as expired when no session is stored', async () => {
            const config = await bootWithTimeboxConfig();

            const result = await config.report('atlas-labs', 7, 'limit');

            expect(result).toBe('session_expired');
            expect(recordTimeboxShown).not.toHaveBeenCalled();
        });

        it('reevaluates the timeboxes on every tracking state change', async () => {
            await boot();
            const [onTrackingChanged] = addTrackingStateListener.mock.calls[0];

            onTrackingChanged();

            expect(reevaluateTimeboxes).toHaveBeenCalledTimes(1);
        });

        it('reevaluates the timeboxes and refreshes the tray title when the timebox list is replaced', async () => {
            await boot();
            const [onReplaced] = setTimeboxesReplacedListener.mock.calls[0];

            onReplaced();

            expect(reevaluateTimeboxes).toHaveBeenCalledTimes(1);
            expect(refreshTrayTitle).toHaveBeenCalledTimes(1);
        });

        it('refreshes the tray title when a timebox changes', async () => {
            await boot();
            const [onChanged] = setTimeboxChangedListener.mock.calls[0];

            onChanged();

            expect(refreshTrayTitle).toHaveBeenCalledTimes(1);
        });
    });

    it('initializes the menu bar Tray once the app is ready', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        expect(initTray).toHaveBeenCalledTimes(1);
        expect(initTray).toHaveBeenCalledWith(expect.any(Function), expect.any(Function));
    });

    it('installs the app menu wired to the About window once the app is ready', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        expect(installAppMenu).toHaveBeenCalledTimes(1);

        installAppMenu.mock.calls[0][0]();

        expect(showAboutWindow).toHaveBeenCalledTimes(1);
    });

    it('brings the app to the front when the tray opens the main window on macOS', async () => {
        const platform = process.platform;
        Object.defineProperty(process, 'platform', { value: 'darwin' });
        const { app, BrowserWindow } = await import('electron');
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();
        const mainWindow = vi.mocked(BrowserWindow).mock.results.at(-1)!.value;
        vi.mocked(app.focus).mockClear();

        initTray.mock.calls[0][1]();

        expect(mainWindow.show).toHaveBeenCalledTimes(1);
        expect(app.focus).toHaveBeenCalledWith({ steal: true });
        Object.defineProperty(process, 'platform', { value: platform });
    });

    it('destroys the Tray before pausing and syncing the session on quit', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        appEvents['before-quit']();

        expect(destroyTray).toHaveBeenCalledTimes(1);
        expect(destroyTray.mock.invocationCallOrder[0]).toBeLessThan(
            pauseTracking.mock.invocationCallOrder[0]
        );
    });

    it('shows the main window when the Dock icon is clicked and no window is visible', async () => {
        const { BrowserWindow } = await import('electron');
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();
        const mainWindow = vi.mocked(BrowserWindow).mock.results.at(-1)!.value;

        appEvents['activate']({}, false);

        expect(mainWindow.show).toHaveBeenCalledTimes(1);
        expect(mainWindow.focus).toHaveBeenCalledTimes(1);
    });

    it('leaves the main window alone when the Dock icon is clicked while it is visible', async () => {
        const { BrowserWindow } = await import('electron');
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();
        const mainWindow = vi.mocked(BrowserWindow).mock.results.at(-1)!.value;
        mainWindow.isVisible.mockReturnValue(true);

        appEvents['activate']({}, true);

        expect(mainWindow.show).not.toHaveBeenCalled();
    });

    it('shows the main window when the Dock icon is clicked while only the About window is open', async () => {
        const { BrowserWindow } = await import('electron');
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();
        const mainWindow = vi.mocked(BrowserWindow).mock.results.at(-1)!.value;
        mainWindow.isVisible.mockReturnValue(false);

        appEvents['activate']({}, true);

        expect(mainWindow.show).toHaveBeenCalledTimes(1);
    });

    it('creates a new main window when the Dock icon is clicked after the old one was closed', async () => {
        const { BrowserWindow } = await import('electron');
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();
        const mainWindow = vi.mocked(BrowserWindow).mock.results.at(-1)!.value;
        mainWindow.isDestroyed.mockReturnValue(true);
        const created = vi.mocked(BrowserWindow).mock.calls.length;

        appEvents['activate']({}, false);

        expect(vi.mocked(BrowserWindow).mock.calls).toHaveLength(created + 1);
    });

    it('keeps the main window on the app page and refuses any other navigation', async () => {
        const { BrowserWindow } = await import('electron');
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();
        const mainWindow = vi.mocked(BrowserWindow).mock.results.at(-1)!.value;
        const [, guard] = mainWindow.webContents.on.mock.calls.find(
            ([event]: [string]) => event === 'will-navigate'
        );

        const away = { preventDefault: vi.fn() };
        guard(away, 'https://evil.example.com/');
        expect(away.preventDefault).toHaveBeenCalledTimes(1);

        const same = { preventDefault: vi.fn() };
        guard(same, 'file:///Applications/Chronos.app/app/index.html');
        expect(same.preventDefault).not.toHaveBeenCalled();
    });

    it('registers the app:info IPC handler and returns app metadata', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        expect(handlers['app:info']).toBeTypeOf('function');
        expect(handlers['app:info']()).toEqual({
            name: 'Chronos',
            version: '0.1.0',
            platform: process.platform,
            copyright: expect.stringContaining('DevSquad')
        });
    });

    it('closes the open period before the last sync leaves for the server', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        appEvents['before-quit']();

        expect(pauseTracking).toHaveBeenCalledTimes(1);
        expect(checkpointNow).toHaveBeenCalledTimes(1);
        expect(syncOnQuit).toHaveBeenCalledTimes(1);

        expect(pauseTracking.mock.invocationCallOrder[0]).toBeLessThan(
            checkpointNow.mock.invocationCallOrder[0]
        );
        expect(checkpointNow.mock.invocationCallOrder[0]).toBeLessThan(
            syncOnQuit.mock.invocationCallOrder[0]
        );
    });

    it('flushes the USB queue on every heartbeat tick', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        const onTick = startHeartbeat.mock.calls[0][0] as () => Promise<void>;
        await onTick();

        expect(flushUsbQueue).toHaveBeenCalledTimes(1);
    });

    it('flushes the git remote queue on every heartbeat tick', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        const onTick = startHeartbeat.mock.calls[0][0] as () => Promise<void>;
        await onTick();

        expect(flushGitRemoteQueue).toHaveBeenCalledTimes(1);
    });

    it('flushes the suspicious activity queue on every heartbeat tick', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        const onTick = startHeartbeat.mock.calls[0][0] as () => Promise<void>;
        await onTick();

        expect(flushSuspiciousActivityQueue).toHaveBeenCalledTimes(1);
    });

    it('refreshes the monitoring settings before flushing on each tick', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        const onTick = startHeartbeat.mock.calls[0][0] as () => Promise<void>;
        await onTick();

        expect(refreshAndReconcileMonitoring).toHaveBeenCalledTimes(1);
        expect(refreshAndReconcileMonitoring.mock.invocationCallOrder[0]).toBeLessThan(
            flushUsbQueue.mock.invocationCallOrder[0]
        );
    });

    it('stops USB and git remote monitoring on quit', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        appEvents['before-quit']();

        expect(stopMonitoring).toHaveBeenCalledTimes(1);
    });

    it('hands the live updates service its window callbacks once the app is ready', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        expect(configureLiveUpdates).toHaveBeenCalledTimes(1);
        expect(configureLiveUpdates).toHaveBeenCalledWith({
            onChanged: expect.any(Function),
            onAlertNotification: expect.any(Function),
            onSessionInvalid: expect.any(Function),
            onTimerCommand: expect.any(Function),
            onSubscribed: expect.any(Function)
        });
    });

    it('checks connectivity before the first live connection attempt at launch', async () => {
        await import('@/main/main.ts');
        await vi.waitFor(() => expect(reconcileLiveConnection).toHaveBeenCalledTimes(1));

        expect(checkConnectivity).toHaveBeenCalledTimes(1);
        expect(checkConnectivity.mock.invocationCallOrder[0]).toBeLessThan(
            reconcileLiveConnection.mock.invocationCallOrder[0]
        );
    });

    it('reconciles the live connection whenever the sync state changes', async () => {
        await import('@/main/main.ts');
        await vi.waitFor(() => expect(reconcileLiveConnection).toHaveBeenCalledTimes(1));

        const { notifySyncStateChanged } = await import('@/main/services/sync/events');
        notifySyncStateChanged();

        expect(reconcileLiveConnection).toHaveBeenCalledTimes(2);
    });

    it.each(['atlas-labs', null])(
        'refreshes the tracked day total when live updates report a change for %s',
        async (organizationSlug) => {
            await import('@/main/main.ts');
            await Promise.resolve();
            await Promise.resolve();

            const { onChanged } = configureLiveUpdates.mock.calls[0][0] as {
                onChanged: (slug: string | null) => void;
            };
            onChanged(organizationSlug);

            await vi.waitFor(() => expect(refreshDailyBaseline).toHaveBeenCalledTimes(1));
            expect(refreshDailyBaseline).toHaveBeenCalledWith(organizationSlug);
        }
    );

    it('reconciles the tracked session before refreshing the day totals when time changes', async () => {
        let finish: () => void = () => {};
        reconcileTrackedPeriods.mockReturnValue(
            new Promise<void>((resolve) => {
                finish = resolve;
            })
        );

        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        const { onChanged } = configureLiveUpdates.mock.calls[0][0] as {
            onChanged: (slug: string | null) => void;
        };
        onChanged('atlas-labs');

        expect(reconcileTrackedPeriods).toHaveBeenCalledWith(expect.any(Function), 'atlas-labs');
        expect(refreshDailyBaseline).not.toHaveBeenCalled();

        finish();
        await vi.waitFor(() => expect(refreshDailyBaseline).toHaveBeenCalledWith('atlas-labs'));
    });

    it('pauses back at the idle start when the app quits with the idle prompt open', async () => {
        const idleStart = { iso: '2026-09-04T12:55:00.000Z', mono: 500 };

        takePendingIdleInstant.mockReturnValue(idleStart);

        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        appEvents['before-quit']();

        expect(pauseTracking).toHaveBeenCalledWith(idleStart);
    });

    it('pauses at the quit instant when no idle prompt is open', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        appEvents['before-quit']();

        expect(pauseTracking).toHaveBeenCalledWith(undefined);
    });

    it('applies an idle episode left open by a hard exit right after restoring the session', async () => {
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });

        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        expect(restoreTracking).toHaveBeenCalledWith('member-1');
        expect(applyPersistedIdleEpisode).toHaveBeenCalledTimes(1);
        expect(restoreTracking.mock.invocationCallOrder[0]).toBeLessThan(
            applyPersistedIdleEpisode.mock.invocationCallOrder[0]
        );
    });

    it('configures the track reminder but does not start it without a stored session', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        expect(configureTrackReminder).toHaveBeenCalledWith({ onRemind: expect.any(Function) });
        expect(startTrackReminder).not.toHaveBeenCalled();
    });

    it('pulls the app to the front when the reminder fires, without starting tracking', async () => {
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        const { BrowserWindow } = await import('electron');

        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();
        const mainWindow = vi.mocked(BrowserWindow).mock.results.at(-1)!.value;

        configureTrackReminder.mock.calls[0][0].onRemind();

        expect(mainWindow.show).toHaveBeenCalledTimes(1);
        expect(mainWindow.focus).toHaveBeenCalled();
    });

    it('starts the track reminder when a session is stored and stops it on quit', async () => {
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });

        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        expect(startTrackReminder).toHaveBeenCalledTimes(1);

        appEvents['before-quit']();

        expect(stopTrackReminder).toHaveBeenCalledTimes(1);
    });
});
