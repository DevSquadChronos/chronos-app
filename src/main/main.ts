import { app, BrowserWindow, ipcMain, powerMonitor } from 'electron';
import { resolve } from 'path';
import { getDb } from './services/db';
import { registerAuthHandlers, revalidateSessionOnResume } from './ipc/auth';
import { registerOrganizationHandlers } from './ipc/organizations';
import { registerPermissionHandlers } from './ipc/permissions';
import { registerTaskHandlers } from './ipc/tasks';
import { registerProjectHandlers } from './ipc/projects';
import { registerTimeboxHandlers } from './ipc/timebox';
import { emitTimeboxAlert } from './ipc/timebox-events';
import { registerTrackReminderHandlers } from './ipc/track-reminder';
import { addTrackingStateListener } from './ipc/tracking-events';
import { registerTimeEntriesHandlers } from './ipc/time-entries';
import { registerTimeSummaryHandlers } from './ipc/time-summary';
import { registerIdleHandlers } from './ipc/idle';
import { registerSyncHandlers } from './ipc/sync';
import { registerWebAppHandlers } from './ipc/webapp';
import { emitSyncStatusChanged } from './ipc/sync-events';
import { emitTimeDataChanged } from './ipc/time-data-events';
import { emitSessionInvalidated } from './ipc/auth-events';
import { emitOpenTask } from './ipc/alerts-events';
import {
    closeTrackReminderNotification,
    configureAlertNotifications,
    showAlertNotification,
    showTimeboxNotification,
    showTrackReminderNotification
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
    startTrackedSession,
    syncOnQuit,
    syncRestoredTracking
} from './ipc/tracking';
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
import { withSession } from './ipc/with-session';
import { listOrganizationTasks } from './services/workspace';
import {
    configureTrackReminder,
    configureTrackReminderStart,
    dismissTrackReminder,
    resetTrackReminderStreak,
    snoozeTrackReminder,
    startFromTrackReminder,
    startTrackReminder,
    stopTrackReminder
} from './services/track-reminder';
import { handleSecondInstanceArgv, registerCallbackProtocol } from './services/chronos-sso';
import { destroyTray, initTray, refreshDailyBaseline } from './native/tray';
import { refreshAndReconcileMonitoring, stopMonitoring } from './services/monitoring';
import { flushUsbQueue } from './services/usb/queue';
import { flushGitRemoteQueue } from './services/git-remotes/queue';
import { registerGitRemotesHandlers } from './ipc/git-remotes';
import { registerUpdateHandlers } from './ipc/updates';
import { emitUpdateStatusChanged } from './ipc/update-events';
import {
    getUpdateStatus,
    isUpdateReadyMoment,
    onUpdateStateChanged,
    takeDownloadedNotification
} from './services/updates/store';
import { initUpdater, startUpdateScheduler } from './services/updates/updater';
import { showUpdateReadyNotification } from './native/notifications/updates';
import { APP_COPYRIGHT } from './constants/app';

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

function whenSignedIn(action: () => void): () => void {
    return () => {
        if (readSession() !== null) action();
    };
}

function openFromTrackReminder(): void {
    pullAppToFront();
    whenSignedIn(dismissTrackReminder)();
}

function showTrackReminder(): void {
    showTrackReminderNotification({
        onStart: () =>
            void startFromTrackReminder().then((outcome) => {
                if (outcome === 'fallback') openFromTrackReminder();
            }),
        onSnooze: whenSignedIn(snoozeTrackReminder),
        onOpen: openFromTrackReminder,
        onDismiss: whenSignedIn(dismissTrackReminder)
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
        platform: process.platform,
        copyright: APP_COPYRIGHT
    }));

    registerAuthHandlers(ipcMain, () => mainWindow);
    registerOrganizationHandlers(ipcMain, () => mainWindow);
    registerPermissionHandlers(ipcMain);
    registerTaskHandlers(ipcMain, () => mainWindow);
    registerProjectHandlers(ipcMain, () => mainWindow);
    registerTimeboxHandlers(ipcMain, () => mainWindow);
    registerTrackReminderHandlers(ipcMain, () => mainWindow);
    registerTimeSummaryHandlers(ipcMain, () => mainWindow);
    registerTimeEntriesHandlers(ipcMain, () => mainWindow);
    registerTrackingHandlers(ipcMain, () => mainWindow);
    registerIdleHandlers(ipcMain);
    registerSyncHandlers(ipcMain);
    registerWebAppHandlers(ipcMain, () => mainWindow);
    registerGitRemotesHandlers(ipcMain, () => mainWindow);
    registerUpdateHandlers(ipcMain, () => mainWindow);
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
    configureTrackReminderStart({
        loadTasks: (slug) =>
            withSession(
                () => mainWindow,
                (token) => listOrganizationTasks(token, slug)
            ),
        start: (input, userId) => startTrackedSession(input, userId, () => mainWindow)
    });
    configureTrackReminder({ onRemind: showTrackReminder });
    addTrackingStateListener((snapshot) => {
        resetTrackReminderStreak();

        if (snapshot || readSession() === null) closeTrackReminderNotification();
    });
    configureLiveUpdates({
        onChanged: (organizationSlug) => {
            emitTimeDataChanged(mainWindow, { organizationSlug });
            void reconcileTrackedPeriods(() => mainWindow, organizationSlug).finally(() =>
                refreshDailyBaseline(organizationSlug)
            );
        },
        onAlertNotification: (payload) => showAlertNotification(payload),
        onSessionInvalid: () => emitSessionInvalidated(mainWindow)
    });
    startHeartbeat(async () => {
        await retryControlQueuePending();
        await refreshAndReconcileMonitoring().catch((error: unknown) => {
            console.error('[monitoring] setting refresh failed', error);
        });
        await retryQueuedActivityUploads();
        await Promise.all([
            retryQueuedUploads(),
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

    initUpdater();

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

    if (app.isPackaged) startUpdateScheduler();

    const storedSession = readSession();

    if (storedSession) {
        restoreTracking(storedSession.userId);
        applyPersistedIdleEpisode();
        syncRestoredTracking(() => mainWindow);
        startTrackReminder();
    }

    void checkConnectivity().then(reconcileLiveConnection);

    mainWindow = createWindow();
    initTray(() => mainWindow, pullAppToFront);

    app.on('activate', (_event, hasVisibleWindows) => {
        if (!hasVisibleWindows) showMainWindow();
    });
});

app.on('before-quit', () => {
    destroyTray();
    stopMonitoring();
    stopTrackReminder();
    pauseTracking(takePendingIdleInstant() ?? undefined);
    checkpointNow();
    syncOnQuit();
});

app.on('window-all-closed', () => {
    if (!isMac) {
        app.quit();
    }
});
