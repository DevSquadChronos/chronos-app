import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, rmSync } from 'node:fs';

const DB_DIR = '/tmp/dtt-app-test-main';
const handlers: Record<string, (...args: unknown[]) => unknown> = {};
const appEvents: Record<string, (...args: unknown[]) => unknown> = {};

const pauseTracking = vi.fn();
const checkpointNow = vi.fn();
const syncOnQuit = vi.fn();
const initTray = vi.fn();
const destroyTray = vi.fn();
const startHeartbeat = vi.fn();
const flushUsbQueue = vi.fn();
const stopMonitoring = vi.fn();
const refreshAndReconcileMonitoring = vi.fn();
const flushGitRemoteQueue = vi.fn();
const refreshDailyBaseline = vi.fn();
const reconcileTrackedPeriods = vi.fn();
const configureLiveUpdates = vi.fn();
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
const configureTrackReminderStart = vi.fn();
const startTrackReminder = vi.fn();
const stopTrackReminder = vi.fn();

vi.mock('@/main/services/idle', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/idle')>(
        '../../src/main/services/idle'
    );

    return {
        ...actual,
        takePendingIdleInstant: (...args: unknown[]) => takePendingIdleInstant(...args),
        applyPersistedIdleEpisode: (...args: unknown[]) => applyPersistedIdleEpisode(...args)
    };
});

const showTrackReminderNotification = vi.fn();
const closeTrackReminderNotification = vi.fn();
const snoozeTrackReminder = vi.fn();
const dismissTrackReminder = vi.fn();

vi.mock('@/main/native/notifications', async () => {
    const actual = await vi.importActual<typeof import('@/main/native/notifications')>(
        '../../src/main/native/notifications'
    );

    return {
        ...actual,
        showTrackReminderNotification: (...args: unknown[]) =>
            showTrackReminderNotification(...args),
        closeTrackReminderNotification: (...args: unknown[]) =>
            closeTrackReminderNotification(...args)
    };
});

vi.mock('@/main/services/track-reminder', () => ({
    configureTrackReminder: (...args: unknown[]) => configureTrackReminder(...args),
    configureTrackReminderStart: (...args: unknown[]) => configureTrackReminderStart(...args),
    startFromTrackReminder: vi.fn(),
    snoozeTrackReminder: (...args: unknown[]) => snoozeTrackReminder(...args),
    dismissTrackReminder: (...args: unknown[]) => dismissTrackReminder(...args),
    startTrackReminder: (...args: unknown[]) => startTrackReminder(...args),
    stopTrackReminder: (...args: unknown[]) => stopTrackReminder(...args),
    resetTrackReminderStreak: vi.fn(),
    forgetTrackReminderState: vi.fn()
}));

vi.mock('@/main/services/storage', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/storage')>(
        '../../src/main/services/storage'
    );

    return { ...actual, readSession: (...args: unknown[]) => readSession(...args) };
});

vi.mock('@/main/native/tray', () => ({
    initTray: (...args: unknown[]) => initTray(...args),
    destroyTray: (...args: unknown[]) => destroyTray(...args),
    refreshDailyBaseline: (...args: unknown[]) => refreshDailyBaseline(...args)
}));

vi.mock('@/main/services/live-updates', () => ({
    configureLiveUpdates: (...args: unknown[]) => configureLiveUpdates(...args),
    reconcileLiveConnection: (...args: unknown[]) => reconcileLiveConnection(...args),
    stopLiveConnection: vi.fn()
}));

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

vi.mock('@/main/services/sync/control-queue', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/sync/control-queue')>(
        '../../src/main/services/sync/control-queue'
    );

    return { ...actual, retryPending: (...args: unknown[]) => retryControlQueue(...args) };
});

vi.mock('@/main/services/screenshot', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/screenshot')>(
        '../../src/main/services/screenshot'
    );

    return { ...actual, retryQueuedUploads: (...args: unknown[]) => retryScreenshots(...args) };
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
        restoreTracking: (...args: unknown[]) => restoreTracking(...args)
    };
});

vi.mock('@/main/ipc/tracking', async () => {
    const actual = await vi.importActual<typeof import('@/main/ipc/tracking')>(
        '../../src/main/ipc/tracking'
    );

    return {
        ...actual,
        syncOnQuit: (...args: unknown[]) => syncOnQuit(...args),
        reconcileTrackedPeriods: (...args: unknown[]) => reconcileTrackedPeriods(...args)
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
                restore: vi.fn(),
                show: vi.fn(),
                focus: vi.fn(),
                loadURL: vi.fn(),
                loadFile: vi.fn(),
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
    powerMonitor: { on: vi.fn() },
    shell: {
        openExternal: vi.fn().mockResolvedValue(undefined)
    },
    safeStorage: {
        isEncryptionAvailable: vi.fn().mockReturnValue(false)
    }
}));

describe('main', () => {
    beforeEach(() => {
        vi.resetModules();
        for (const key of Object.keys(handlers)) delete handlers[key];
        for (const key of Object.keys(appEvents)) delete appEvents[key];
        pauseTracking.mockReset();
        checkpointNow.mockReset();
        syncOnQuit.mockReset();
        initTray.mockReset();
        destroyTray.mockReset();
        startHeartbeat.mockReset();
        flushUsbQueue.mockReset().mockResolvedValue(undefined);
        stopMonitoring.mockReset();
        refreshAndReconcileMonitoring.mockReset().mockResolvedValue(undefined);
        flushGitRemoteQueue.mockReset().mockResolvedValue(undefined);
        refreshDailyBaseline.mockReset();
        reconcileTrackedPeriods.mockReset();
        reconcileTrackedPeriods.mockResolvedValue(undefined);
        configureLiveUpdates.mockReset();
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
        configureTrackReminderStart.mockReset();
        showTrackReminderNotification.mockReset();
        closeTrackReminderNotification.mockReset();
        snoozeTrackReminder.mockReset();
        dismissTrackReminder.mockReset();
        startTrackReminder.mockReset();
        stopTrackReminder.mockReset();
        readSession.mockReset();
        readSession.mockReturnValue(null);

        mkdirSync(DB_DIR, { recursive: true });
    });

    afterEach(() => {
        for (const suffix of ['', '-wal', '-shm']) {
            rmSync(`${DB_DIR}/chronos.sqlite3${suffix}`, { force: true });
        }
    });

    describe('sync heartbeat', () => {
        async function boot() {
            await import('@/main/main.ts');
            await Promise.resolve();
            await Promise.resolve();
        }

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
    });

    it('initializes the menu bar Tray once the app is ready', async () => {
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        expect(initTray).toHaveBeenCalledTimes(1);
        expect(initTray).toHaveBeenCalledWith(expect.any(Function), expect.any(Function));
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

    it('leaves the windows alone when the Dock icon is clicked while one is visible', async () => {
        const { BrowserWindow } = await import('electron');
        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();
        const mainWindow = vi.mocked(BrowserWindow).mock.results.at(-1)!.value;

        appEvents['activate']({}, true);

        expect(mainWindow.show).not.toHaveBeenCalled();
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

        expect(vi.mocked(BrowserWindow).mock.calls.length).toBe(created + 1);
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
            onSessionInvalid: expect.any(Function)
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
        expect(configureTrackReminderStart).toHaveBeenCalledWith({
            loadTasks: expect.any(Function),
            start: expect.any(Function)
        });
        expect(startTrackReminder).not.toHaveBeenCalled();
    });

    it('does not touch the reminder state from a notification left over after sign-out', async () => {
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });

        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        configureTrackReminder.mock.calls[0][0].onRemind();
        const notificationHandlers = showTrackReminderNotification.mock.calls[0][0];

        readSession.mockReturnValue(null);
        notificationHandlers.onSnooze();
        notificationHandlers.onDismiss();

        expect(snoozeTrackReminder).not.toHaveBeenCalled();
        expect(dismissTrackReminder).not.toHaveBeenCalled();

        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        notificationHandlers.onSnooze();
        notificationHandlers.onDismiss();

        expect(snoozeTrackReminder).toHaveBeenCalledTimes(1);
        expect(dismissTrackReminder).toHaveBeenCalledTimes(1);
    });

    it('closes the reminder notification on sign-out but not on a plain stop', async () => {
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        const { emitTrackingStateChanged } = await import('@/main/ipc/tracking-events');

        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        emitTrackingStateChanged(null, null);
        expect(closeTrackReminderNotification).not.toHaveBeenCalled();

        readSession.mockReturnValue(null);
        emitTrackingStateChanged(null, null);
        expect(closeTrackReminderNotification).toHaveBeenCalledTimes(1);
    });

    it('closes the reminder notification once tracking starts by any means', async () => {
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        const { emitTrackingStateChanged } = await import('@/main/ipc/tracking-events');

        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();

        emitTrackingStateChanged(null, { status: 'running' } as never);

        expect(closeTrackReminderNotification).toHaveBeenCalledTimes(1);
    });

    it('opens the app and dismisses when the notification body is clicked', async () => {
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        const { BrowserWindow } = await import('electron');

        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();
        const mainWindow = vi.mocked(BrowserWindow).mock.results.at(-1)!.value;

        configureTrackReminder.mock.calls[0][0].onRemind();
        showTrackReminderNotification.mock.calls[0][0].onOpen();

        expect(mainWindow.show).toHaveBeenCalledTimes(1);
        expect(dismissTrackReminder).toHaveBeenCalledTimes(1);
    });

    it('opens the app and dismisses when Start tracking falls back', async () => {
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        const { BrowserWindow } = await import('electron');
        const { startFromTrackReminder } = await import('@/main/services/track-reminder');
        vi.mocked(startFromTrackReminder).mockResolvedValueOnce('fallback');

        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();
        const mainWindow = vi.mocked(BrowserWindow).mock.results.at(-1)!.value;

        configureTrackReminder.mock.calls[0][0].onRemind();
        showTrackReminderNotification.mock.calls[0][0].onStart();
        await new Promise((resolve) => setImmediate(resolve));

        expect(startFromTrackReminder).toHaveBeenCalledTimes(1);
        expect(mainWindow.show).toHaveBeenCalledTimes(1);
        expect(dismissTrackReminder).toHaveBeenCalledTimes(1);
    });

    it('stays quiet when Start tracking starts or finds a session already running', async () => {
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        const { BrowserWindow } = await import('electron');
        const { startFromTrackReminder } = await import('@/main/services/track-reminder');
        vi.mocked(startFromTrackReminder).mockClear();
        vi.mocked(startFromTrackReminder)
            .mockResolvedValueOnce('started')
            .mockResolvedValueOnce('busy');

        await import('@/main/main.ts');
        await Promise.resolve();
        await Promise.resolve();
        const mainWindow = vi.mocked(BrowserWindow).mock.results.at(-1)!.value;

        configureTrackReminder.mock.calls[0][0].onRemind();
        showTrackReminderNotification.mock.calls[0][0].onStart();
        await new Promise((resolve) => setImmediate(resolve));
        showTrackReminderNotification.mock.calls[0][0].onStart();
        await new Promise((resolve) => setImmediate(resolve));

        expect(startFromTrackReminder).toHaveBeenCalledTimes(2);
        expect(mainWindow.show).not.toHaveBeenCalled();
        expect(dismissTrackReminder).not.toHaveBeenCalled();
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
