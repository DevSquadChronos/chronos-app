import { join, resolve } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, powerMonitor } from 'electron';
import { CLI_SOCKET_FILE_NAME } from '@/contracts/cli';
import type { CliResponse } from '@/contracts/cli';
import { SCREEN_RECORDING_STATUS } from '@/contracts/permissions';
import { TRACKING_STATUS } from '@/contracts/tracking';
import { APP_COPYRIGHT } from './constants/app';
import { CLI_REQUEST_TIMEOUT_MS } from './constants/cli';
import { t } from './i18n';
import { registerAboutHandlers } from './ipc/about';
import { emitOpenTask } from './ipc/alerts-events';
import { registerAuthHandlers, revalidateSessionOnResume } from './ipc/auth';
import { emitSessionInvalidated } from './ipc/auth-events';
import { registerCalendarHandlers } from './ipc/calendar';
import { registerClockHandlers } from './ipc/clock';
import { registerGitRemotesHandlers } from './ipc/git-remotes';
import { registerIdleHandlers } from './ipc/idle';
import { registerLanguageHandlers } from './ipc/language';
import { registerOrganizationHandlers } from './ipc/organizations';
import { registerPermissionHandlers } from './ipc/permissions';
import { registerProjectHandlers } from './ipc/projects';
import { registerSyncHandlers } from './ipc/sync';
import { emitSyncStatusChanged } from './ipc/sync-events';
import { registerTargetHoursHandlers } from './ipc/target-hours';
import { registerTaskHandlers } from './ipc/tasks';
import { emitTimeDataChanged } from './ipc/time-data-events';
import { registerTimeEntriesHandlers } from './ipc/time-entries';
import { registerTimeSummaryHandlers } from './ipc/time-summary';
import { registerTimeboxHandlers } from './ipc/timebox';
import { emitTimeboxAlert } from './ipc/timebox-events';
import { registerTimezoneHandlers } from './ipc/timezone';
import { emitTimezoneChanged } from './ipc/timezone-events';
import { registerTrackReminderHandlers } from './ipc/track-reminder';
import {
    excludeIdleSpanFrom,
    pauseTrackedSession,
    pauseTrackedSessionAt,
    reconcileTrackedPeriods,
    registerTrackingHandlers,
    resumeTrackedSession,
    startTrackedTask,
    stopTrackedSession,
    switchTrackedTask,
    syncOnQuit,
    syncRestoredTracking
} from './ipc/tracking';
import { addTrackingStateListener } from './ipc/tracking-events';
import { emitUpdateStatusChanged } from './ipc/update-events';
import { registerUpdateHandlers } from './ipc/updates';
import { registerWebAppHandlers } from './ipc/webapp';
import { withSession } from './ipc/with-session';
import { showAboutWindow } from './native/about/window';
import { installAppMenu } from './native/app-menu';
import {
    configureAlertNotifications,
    showAlertNotification,
    showTimeboxNotification
} from './native/notifications';
import {
    showUpdateReadyNotification,
    showUpdateRequiredNotification
} from './native/notifications/updates';
import {
    destroyTray,
    getPopupWebContents,
    handleTimezoneChange,
    initTray,
    refreshDailyBaseline,
    refreshTrayTitle
} from './native/tray';
import { getActiveOrganizationSlug } from './services/active-organization';
import { retryQueuedUploads as retryQueuedActivityUploads } from './services/activity-report';
import { onUpgradeRequired } from './services/api';
import { handleSecondInstanceArgv, registerCallbackProtocol } from './services/chronos-sso';
import { createCliCommandHandler } from './services/cli/commands';
import { installCliLink } from './services/cli/install';
import { startCliServer, stopCliServer } from './services/cli/server';
import { startClockMonitor, stopClockMonitor } from './services/clock/monitor';
import { getDb } from './services/db';
import { maybeReportDevice } from './services/device/reporter';
import { loadEffectiveTimezone, setEffectiveTimezoneListener } from './services/effective-timezone';
import { flushGitRemoteQueue } from './services/git-remotes/queue';
import {
    applyPersistedIdleEpisode,
    setIdleAttentionHandler,
    setIdleTransitions,
    setIdleWindowProvider,
    takePendingIdleInstant
} from './services/idle';
import {
    createStartLinkReceiver,
    findStartLink,
    startLinkErrorKey
} from './services/jira-start-link';
import type { StartLinkErrorCode } from './services/jira-start-link';
import { configureLiveUpdates, reconcileLiveConnection } from './services/live-updates';
import { refreshAndReconcileMonitoring, stopMonitoring } from './services/monitoring';
import { getScreenRecordingStatus } from './services/permissions/screen-recording';
import { retryQueuedUploads, setMainWindowProvider } from './services/screenshot';
import { readSession } from './services/storage';
import { flushSuspiciousActivityQueue } from './services/suspicious-activity/queue';
import { retryPending as retryControlQueuePending } from './services/sync/control-queue';
import { onSyncStateChanged } from './services/sync/events';
import { checkConnectivity, startHeartbeat } from './services/sync/heartbeat';
import { getSyncStatus } from './services/sync/status';
import { retryQueuedUploads as retryQueuedTimeReportUploads } from './services/time-report';
import { setTimeboxChangedListener } from './services/timebox';
import { recordTimeboxShown } from './services/timebox/api';
import { setTimeboxesReplacedListener } from './services/timebox/cache';
import {
    configureTimeboxMonitor,
    reevaluate as reevaluateTimeboxes,
    retryReports as retryTimeboxReports
} from './services/timebox/monitor';
import {
    catchUpTimerCommands,
    configureTimerCommands,
    runTimerCommand
} from './services/timer-commands';
import {
    configureTrackReminder,
    noteTrackReminderTracking,
    startTrackReminder,
    stopTrackReminder
} from './services/track-reminder';
import { syncTrackReminderPreferences } from './services/track-reminder/preferences';
import { checkpointNow, getSnapshot, pauseTracking, restoreTracking } from './services/tracking';
import { localEntriesToday } from './services/tracking/local-entries';
import {
    getUpdateStatus,
    isUpdateReadyMoment,
    onUpdateStateChanged,
    takeDownloadedNotification
} from './services/updates/store';
import { checkForUpdates, initUpdater, startUpdateScheduler } from './services/updates/updater';
import { flushUsbQueue } from './services/usb/queue';
import { openDashboard } from './services/webapp';
import { isKnownOrganization, listOrganizations } from './services/workspace';

const isDev: boolean = process.env.NODE_ENV === 'development';
const isMac: boolean = process.platform === 'darwin';
const devServerPort: string = process.env.DEV_SERVER_PORT ?? '5174';
const syncHeartbeatIntervalMs: number = Number(process.env.SYNC_HEARTBEAT_INTERVAL_MS) || 60_000;

let mainWindow: BrowserWindow | null = null;
let cliCommandHandler: ((payload: unknown) => Promise<CliResponse>) | null = null;
const startLinkReceiver = createStartLinkReceiver();

const gotSingleInstanceLock = isMac ? true : app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
    app.quit();
} else {
    app.on('second-instance', (_event, argv) => {
        handleSecondInstanceArgv(argv);

        const startLink = findStartLink(argv);

        if (startLink) {
            startLinkReceiver.receive(startLink);
        }

        if (mainWindow) {
            if (mainWindow.isMinimized()) {
                mainWindow.restore();
            }

            mainWindow.focus();
        }
    });
}

function createWindow(): BrowserWindow {
    const win = new BrowserWindow({
        width: 1200,
        height: 660,
        minWidth: 640,
        minHeight: 480,
        show: false,
        resizable: true,
        fullscreenable: true,
        titleBarStyle: isMac ? 'hiddenInset' : 'default',
        trafficLightPosition: { x: 10, y: 8 },
        webPreferences: {
            preload: resolve(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false
        }
    });

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, url) => {
        if (url !== win.webContents.getURL()) {
            event.preventDefault();
        }
    });

    win.once('ready-to-show', () => win.show());

    win.on('focus', () => {
        void revalidateSessionOnResume(win);
    });

    const logLoadFailure = (error: unknown): void => {
        console.error('[window] load failed', error);
    };

    if (isDev) {
        win.loadURL(`http://localhost:${devServerPort}`).catch(logLoadFailure);
        win.webContents.openDevTools({ mode: 'detach' });
    } else {
        win.loadFile(resolve(__dirname, 'app/index.html')).catch(logLoadFailure);
    }

    return win;
}

function showMainWindow(): void {
    if (!mainWindow || mainWindow.isDestroyed()) {
        mainWindow = createWindow();

        return;
    }

    if (mainWindow.isMinimized()) {
        mainWindow.restore();
    }

    mainWindow.show();
    mainWindow.moveTop();
    mainWindow.focus();
}

function pullAppToFront(): void {
    showMainWindow();

    if (isMac) {
        app.focus({ steal: true });
    }
}

// macOS delivers the Jira start link here, also when the link launches the app (before `ready`).
app.on('open-url', (event, url) => {
    if (startLinkReceiver.receive(url)) {
        event.preventDefault();
    }
});

async function showStartLinkError(code: StartLinkErrorCode): Promise<void> {
    await dialog.showMessageBox({
        type: 'error',
        buttons: [t('OK')],
        defaultId: 0,
        message: t('Could not start the task'),
        detail: t(startLinkErrorKey(code))
    });
}

function isTrackedTask(taskId: number, status: string): boolean {
    const snapshot = getSnapshot();

    return snapshot?.task.id === taskId && snapshot.status === status;
}

function configureTimeboxes(): void {
    const getWindow = () => mainWindow;

    configureTimeboxMonitor({
        notify: (alert) =>
            showTimeboxNotification(alert, {
                onPause: (taskId) => {
                    if (isTrackedTask(taskId, TRACKING_STATUS.RUNNING)) {
                        pauseTrackedSession(getWindow, null);
                    }
                },
                onResume: (taskId) => {
                    if (isTrackedTask(taskId, TRACKING_STATUS.PAUSED)) {
                        resumeTrackedSession(getWindow);
                    }
                },
                onOpen: pullAppToFront
            }),
        emitAlert: (alert) => emitTimeboxAlert(mainWindow, alert),
        pause: () => pauseTrackedSession(getWindow, null).ok,
        report: async (organizationSlug, taskId, kind) => {
            const session = readSession();

            if (!session) {
                return 'session_expired';
            }

            return recordTimeboxShown(session.token, organizationSlug, taskId, kind);
        }
    });
    addTrackingStateListener(() => reevaluateTimeboxes());
    setTimeboxesReplacedListener(() => {
        reevaluateTimeboxes();
        refreshTrayTitle();
    });
    setTimeboxChangedListener(refreshTrayTitle);
    powerMonitor.on('resume', reevaluateTimeboxes);
}

function configureTimezone(): void {
    loadEffectiveTimezone();
    setEffectiveTimezoneListener((timezone) => {
        emitTimezoneChanged(mainWindow, timezone);
        handleTimezoneChange();
        reevaluateTimeboxes();
        emitTimeDataChanged(mainWindow, { organizationSlug: getActiveOrganizationSlug() });
    });
}

function startApp(): void {
    getDb();
    configureTimezone();

    ipcMain.handle('app:info', () => ({
        name: app.getName(),
        version: app.getVersion(),
        platform: process.platform,
        copyright: APP_COPYRIGHT
    }));

    registerAuthHandlers(ipcMain, () => mainWindow);
    registerOrganizationHandlers(ipcMain, () => mainWindow);
    registerPermissionHandlers(ipcMain);
    registerTaskHandlers(ipcMain, () => mainWindow);
    registerCalendarHandlers(ipcMain, () => mainWindow);
    registerProjectHandlers(ipcMain, () => mainWindow);
    registerTimeboxHandlers(ipcMain, () => mainWindow);
    registerTrackReminderHandlers(ipcMain, () => mainWindow);
    registerTimeSummaryHandlers(ipcMain, () => mainWindow);
    registerTargetHoursHandlers(ipcMain, () => mainWindow);
    registerTimezoneHandlers(ipcMain, () => mainWindow);
    registerTimeEntriesHandlers(ipcMain, () => mainWindow);
    registerTrackingHandlers(ipcMain, () => mainWindow);
    registerIdleHandlers(ipcMain);
    registerSyncHandlers(ipcMain);
    registerWebAppHandlers(ipcMain, () => mainWindow);
    registerGitRemotesHandlers(ipcMain, () => mainWindow);
    registerClockHandlers(ipcMain, { getMainWindow: () => mainWindow, getPopupWebContents });
    registerUpdateHandlers(ipcMain, () => mainWindow);
    registerLanguageHandlers(ipcMain, () => mainWindow);
    registerAboutHandlers(ipcMain);
    installAppMenu(showAboutWindow);
    registerCallbackProtocol();
    setMainWindowProvider(() => mainWindow);
    setIdleWindowProvider(() => mainWindow);
    setIdleAttentionHandler(pullAppToFront);
    setIdleTransitions({
        pauseAt: pauseTrackedSessionAt,
        excludeIdleSpan: excludeIdleSpanFrom
    });
    configureAlertNotifications({
        onOpenTask: (input) => {
            pullAppToFront();
            emitOpenTask(mainWindow, input);
        },
        onOpenChronos: (organizationSlug) => void openDashboard(organizationSlug)
    });
    configureTimeboxes();
    startClockMonitor();
    configureTrackReminder({ onRemind: pullAppToFront });
    addTrackingStateListener((snapshot) => {
        noteTrackReminderTracking(snapshot?.status === TRACKING_STATUS.RUNNING);
    });
    configureTimerCommands({
        withSession: (read) => withSession(() => mainWindow, read),
        startTrackedTask: (input) => startTrackedTask(input, () => mainWindow),
        switchTrackedTask: (input) => switchTrackedTask(input, () => mainWindow),
        pauseTrackedSession: () => pauseTrackedSession(() => mainWindow),
        resumeTrackedSession: () => resumeTrackedSession(() => mainWindow),
        canTrack: () => getScreenRecordingStatus() === SCREEN_RECORDING_STATUS.GRANTED
    });
    configureLiveUpdates({
        onChanged: (organizationSlug) => {
            emitTimeDataChanged(mainWindow, { organizationSlug });
            void reconcileTrackedPeriods(() => mainWindow, organizationSlug).finally(() =>
                refreshDailyBaseline(organizationSlug)
            );
        },
        onAlertNotification: (payload) => showAlertNotification(payload),
        onSessionInvalid: () => emitSessionInvalidated(mainWindow),
        onTimerCommand: (command) => void runTimerCommand(command),
        onSubscribed: () => void catchUpTimerCommands()
    });
    startHeartbeat(async () => {
        await retryControlQueuePending();
        await refreshAndReconcileMonitoring().catch((error: unknown) => {
            console.error('[monitoring] setting refresh failed', error);
        });
        await syncTrackReminderPreferences().catch((error: unknown) => {
            console.error('[track-reminder] preferences sync failed', error);
        });
        await maybeReportDevice().catch((error: unknown) => {
            console.error('[device] report failed', error);
        });
        await retryQueuedActivityUploads();
        await Promise.all([
            retryQueuedUploads(),
            flushUsbQueue(),
            flushGitRemoteQueue(),
            flushSuspiciousActivityQueue(),
            retryQueuedTimeReportUploads(),
            retryTimeboxReports()
        ]);
        emitSyncStatusChanged(mainWindow, getSyncStatus());
    }, syncHeartbeatIntervalMs);
    onSyncStateChanged(() => {
        emitSyncStatusChanged(mainWindow, getSyncStatus());
        reconcileLiveConnection();
    });

    initUpdater();

    onUpgradeRequired(() => {
        onUpgradeRequired(null);
        showUpdateRequiredNotification({ onOpen: pullAppToFront });
        void checkForUpdates();
    });

    let previousUpdateState = getUpdateStatus().state;

    onUpdateStateChanged(() => {
        const status = getUpdateStatus();
        const readyMoment = isUpdateReadyMoment(previousUpdateState, status);

        previousUpdateState = status.state;
        emitUpdateStatusChanged(mainWindow, status);

        if (readyMoment && status.version && takeDownloadedNotification(status.version)) {
            showUpdateReadyNotification(status.version, { onOpen: pullAppToFront });
        }
    });

    if (app.isPackaged) {
        startUpdateScheduler();
    }

    const storedSession = readSession();

    if (storedSession) {
        restoreTracking(storedSession.userId);
        applyPersistedIdleEpisode();
        syncRestoredTracking(() => mainWindow);
        void syncTrackReminderPreferences();
        startTrackReminder();
    }

    void checkConnectivity().then(reconcileLiveConnection);

    mainWindow = createWindow();
    initTray(() => mainWindow, pullAppToFront);

    cliCommandHandler = createCliCommandHandler({
        withSession: (read) => withSession(() => mainWindow, read),
        startTrackedTask: (input) => startTrackedTask(input, () => mainWindow),
        switchTrackedTask: (input) => switchTrackedTask(input, () => mainWindow),
        stopTrackedSession: () => stopTrackedSession(() => mainWindow),
        pauseTrackedSession: () => pauseTrackedSession(() => mainWindow),
        resumeTrackedSession: () => resumeTrackedSession(() => mainWindow),
        localEntriesToday,
        isSignedIn: () => readSession() !== null,
        sessionUserId: () => readSession()?.userId ?? null,
        canTrack: () => getScreenRecordingStatus() === SCREEN_RECORDING_STATUS.GRANTED
    });

    startLinkReceiver.ready({
        bringAppToFront: pullAppToFront,
        isKnownOrganization,
        listOrganizations: () =>
            withSession(
                () => mainWindow,
                (token) => listOrganizations(token, CLI_REQUEST_TIMEOUT_MS)
            ),
        runCliCommand: cliCommandHandler,
        showError: showStartLinkError
    });

    const launchStartLink = isMac ? null : findStartLink(process.argv);

    if (launchStartLink) {
        startLinkReceiver.receive(launchStartLink);
    }

    if (isMac) {
        startCliServer(join(app.getPath('userData'), CLI_SOCKET_FILE_NAME), cliCommandHandler);

        if (app.isPackaged) {
            installCliLink(process.resourcesPath);
        }
    }

    app.on('activate', () => {
        if (mainWindow === null || mainWindow.isDestroyed() || !mainWindow.isVisible()) {
            showMainWindow();
        }
    });
}

function stopBackgroundServices(): void {
    stopCliServer();
    destroyTray();
    stopMonitoring();
    stopClockMonitor();
    stopTrackReminder();
}

function onStartupFailure(error: unknown): void {
    console.error('[startup] failed', error);

    try {
        stopBackgroundServices();
    } catch (cleanupError) {
        console.error('[startup] cleanup failed', cleanupError);
    }

    dialog.showErrorBox(
        t('Chronos could not start'),
        t(
            'Something went wrong while starting Chronos. Open it again, and contact support if it keeps happening.'
        )
    );
    app.exit(1);
}

app.whenReady().then(startApp).catch(onStartupFailure);

app.on('before-quit', () => {
    stopBackgroundServices();
    pauseTracking(takePendingIdleInstant() ?? undefined);
    checkpointNow();
    syncOnQuit();
});

app.on('window-all-closed', () => {
    if (!isMac) {
        app.quit();
    }
});
