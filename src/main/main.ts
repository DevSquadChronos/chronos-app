import { app, BrowserWindow, ipcMain, powerMonitor } from 'electron';
import { join, resolve } from 'path';
import { getDb } from './services/db';
import { registerAuthHandlers, revalidateSessionOnResume } from './ipc/auth';
import { registerOrganizationHandlers } from './ipc/organizations';
import { registerPermissionHandlers } from './ipc/permissions';
import { registerTaskHandlers } from './ipc/tasks';
import { registerProjectHandlers } from './ipc/projects';
import { registerTimeboxHandlers } from './ipc/timebox';
import { emitTimeboxAlert } from './ipc/timebox-events';
import { addTrackingStateListener } from './ipc/tracking-events';
import { registerTimeEntriesHandlers } from './ipc/time-entries';
import { localEntriesToday } from './services/tracking/local-entries';
import { getScreenRecordingStatus } from './services/permissions/screen-recording';
import { SCREEN_RECORDING_STATUS } from '@/contracts/permissions';
import { registerTimeSummaryHandlers } from './ipc/time-summary';
import { registerIdleHandlers } from './ipc/idle';
import { registerSyncHandlers } from './ipc/sync';
import { registerWebAppHandlers } from './ipc/webapp';
import { emitSyncStatusChanged } from './ipc/sync-events';
import { emitTimeDataChanged } from './ipc/time-data-events';
import { emitSessionInvalidated } from './ipc/auth-events';
import { emitOpenTask } from './ipc/alerts-events';
import {
    configureAlertNotifications,
    showAlertNotification,
    showTimeboxNotification
} from './native/notifications';
import {
    configureTimeboxMonitor,
    reevaluate as reevaluateTimeboxes,
    retryReports as retryTimeboxReports
} from './services/timebox/monitor';
import { setTimeboxesReplacedListener } from './services/timebox/cache';
import { recordTimeboxShown } from './services/timebox/api';
import { openDashboard } from './services/webapp';
import { onSyncStateChanged } from './services/sync/events';
import { getSyncStatus } from './services/sync/status';
import { retryPending as retryControlQueuePending } from './services/sync/control-queue';
import { checkConnectivity, startHeartbeat } from './services/sync/heartbeat';
import { configureLiveUpdates, reconcileLiveConnection } from './services/live-updates';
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
import { withSession } from './ipc/with-session';
import { checkpointNow, getSnapshot, pauseTracking, restoreTracking } from './services/tracking';
import { TRACKING_STATUS } from '@/contracts/tracking';
import { retryQueuedUploads, setMainWindowProvider } from './services/screenshot';
import { retryQueuedUploads as retryQueuedActivityUploads } from './services/activity-report';
import { retryQueuedUploads as retryQueuedTimeReportUploads } from './services/time-report';
import {
    applyPersistedIdleEpisode,
    setIdleAttentionHandler,
    setIdleTransitions,
    setIdleWindowProvider,
    takePendingIdleInstant
} from './services/idle';
import { readSession } from './services/storage';
import { handleSecondInstanceArgv, registerCallbackProtocol } from './services/chronos-sso';
import { destroyTray, initTray, refreshDailyBaseline } from './native/tray';
import { refreshAndReconcileMonitoring, stopMonitoring } from './services/monitoring';
import { flushUsbQueue } from './services/usb/queue';
import { flushGitRemoteQueue } from './services/git-remotes/queue';
import { registerGitRemotesHandlers } from './ipc/git-remotes';
import { createCliCommandHandler } from './services/cli/commands';
import { startCliServer, stopCliServer } from './services/cli/server';
import { installCliLink } from './services/cli/install';
import { CLI_SOCKET_FILE_NAME } from '@/contracts/cli';

const isDev: boolean = process.env.NODE_ENV === 'development';
const isMac: boolean = process.platform === 'darwin';
const devServerPort: string = process.env.DEV_SERVER_PORT ?? '5174';
const syncHeartbeatIntervalMs: number = Number(process.env.SYNC_HEARTBEAT_INTERVAL_MS) || 60_000;

let mainWindow: BrowserWindow | null = null;

const gotSingleInstanceLock = isMac ? true : app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
    app.quit();
} else {
    app.on('second-instance', (_event, argv) => {
        handleSecondInstanceArgv(argv);

        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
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

    if (isDev) {
        win.loadURL(`http://localhost:${devServerPort}`);
        win.webContents.openDevTools({ mode: 'detach' });
    } else {
        win.loadFile(resolve(__dirname, 'app/index.html'));
    }

    return win;
}

function showMainWindow(): void {
    if (!mainWindow || mainWindow.isDestroyed()) {
        mainWindow = createWindow();
        return;
    }

    if (mainWindow.isMinimized()) mainWindow.restore();

    mainWindow.show();
    mainWindow.focus();
}

function pullAppToFront(): void {
    showMainWindow();

    if (isMac) app.focus({ steal: true });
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

            if (!session) return 'session_expired';

            return recordTimeboxShown(session.token, organizationSlug, taskId, kind);
        }
    });
    addTrackingStateListener(() => reevaluateTimeboxes());
    setTimeboxesReplacedListener(reevaluateTimeboxes);
    powerMonitor.on('resume', reevaluateTimeboxes);
}

app.whenReady().then(() => {
    getDb();

    ipcMain.handle('app:info', () => ({
        name: app.getName(),
        version: app.getVersion(),
        platform: process.platform
    }));

    registerAuthHandlers(ipcMain, () => mainWindow);
    registerOrganizationHandlers(ipcMain, () => mainWindow);
    registerPermissionHandlers(ipcMain);
    registerTaskHandlers(ipcMain, () => mainWindow);
    registerProjectHandlers(ipcMain, () => mainWindow);
    registerTimeboxHandlers(ipcMain, () => mainWindow);
    registerTimeSummaryHandlers(ipcMain, () => mainWindow);
    registerTimeEntriesHandlers(ipcMain, () => mainWindow);
    registerTrackingHandlers(ipcMain, () => mainWindow);
    registerIdleHandlers(ipcMain);
    registerSyncHandlers(ipcMain);
    registerWebAppHandlers(ipcMain, () => mainWindow);
    registerGitRemotesHandlers(ipcMain, () => mainWindow);
    registerCallbackProtocol();
    setMainWindowProvider(() => mainWindow);
    setIdleWindowProvider(() => mainWindow);
    setIdleAttentionHandler(pullAppToFront);
    setIdleTransitions({ pauseAt: pauseTrackedSessionAt, excludeIdleSpan: excludeIdleSpanFrom });
    configureAlertNotifications({
        onOpenTask: (input) => {
            pullAppToFront();
            emitOpenTask(mainWindow, input);
        },
        onOpenChronos: (organizationSlug) => void openDashboard(organizationSlug)
    });
    configureTimeboxes();
    const refreshTimeData = (organizationSlug: string | null): void => {
        emitTimeDataChanged(mainWindow, { organizationSlug });
        void reconcileTrackedPeriods(() => mainWindow, organizationSlug).finally(() =>
            refreshDailyBaseline(organizationSlug)
        );
    };

    configureLiveUpdates({
        onChanged: refreshTimeData,
        onAlertNotification: (payload) => showAlertNotification(payload),
        onSessionInvalid: () => emitSessionInvalidated(mainWindow)
    });
    startHeartbeat(async () => {
        await retryControlQueuePending();
        await refreshAndReconcileMonitoring().catch((error: unknown) => {
            console.error('[monitoring] setting refresh failed', error);
        });
        await Promise.all([
            retryQueuedUploads(),
            retryQueuedActivityUploads(),
            flushUsbQueue(),
            flushGitRemoteQueue(),
            retryQueuedTimeReportUploads(),
            retryTimeboxReports()
        ]);
        emitSyncStatusChanged(mainWindow, getSyncStatus());
    }, syncHeartbeatIntervalMs);
    onSyncStateChanged(() => {
        emitSyncStatusChanged(mainWindow, getSyncStatus());
        reconcileLiveConnection();
    });

    const storedSession = readSession();

    if (storedSession) {
        restoreTracking(storedSession.userId);
        applyPersistedIdleEpisode();
        syncRestoredTracking(() => mainWindow);
    }

    void checkConnectivity().then(reconcileLiveConnection);

    mainWindow = createWindow();
    initTray(() => mainWindow, pullAppToFront);
    if (isMac) {
        startCliServer(
            join(app.getPath('userData'), CLI_SOCKET_FILE_NAME),
            createCliCommandHandler({
                withSession: (read) => withSession(() => mainWindow, read),
                startTrackedTask: (input) => startTrackedTask(input, () => mainWindow),
                switchTrackedTask: (input) => switchTrackedTask(input, () => mainWindow),
                stopTrackedSession: () => stopTrackedSession(() => mainWindow),
                pauseTrackedSession: () => pauseTrackedSession(() => mainWindow),
                resumeTrackedSession: () => resumeTrackedSession(() => mainWindow),
                localEntriesToday,
                notifyTimeDataChanged: refreshTimeData,
                isSignedIn: () => readSession() !== null,
                sessionUserId: () => readSession()?.userId ?? null,
                canTrack: () => getScreenRecordingStatus() === SCREEN_RECORDING_STATUS.GRANTED
            })
        );

        if (app.isPackaged) installCliLink(process.resourcesPath);
    }

    app.on('activate', (_event, hasVisibleWindows) => {
        if (!hasVisibleWindows) showMainWindow();
    });
});

app.on('before-quit', () => {
    stopCliServer();
    destroyTray();
    stopMonitoring();
    pauseTracking(takePendingIdleInstant() ?? undefined);
    checkpointNow();
    syncOnQuit();
});

app.on('window-all-closed', () => {
    if (!isMac) {
        app.quit();
    }
});
