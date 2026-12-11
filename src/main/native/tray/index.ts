import { app, ipcMain, Tray } from 'electron';
import type { BrowserWindow } from 'electron';
import { SIGN_OUT_ERROR_CODE } from '@/contracts/auth';
import type { WorkspaceTask } from '@/contracts/organizations';
import { TRACKING_STATUS } from '@/contracts/tracking';
import type { TrackingSnapshot } from '@/contracts/tracking';
import { attemptSignOut } from '@/main/ipc/auth';
import { emitSignedOut } from '@/main/ipc/auth-events';
import {
    applyTrackingSwitch,
    pauseTrackedSession,
    resumeTrackedSession
} from '@/main/ipc/tracking';
import { emitTrackingStateChanged, setTrayTrackingStateListener } from '@/main/ipc/tracking-events';
import { registerTrayHandlers, unregisterTrayHandlers } from '@/main/ipc/tray';
import { getActiveOrganizationSlug } from '@/main/services/active-organization';
import { TrustedDate } from '@/main/services/clock';
import { readSession } from '@/main/services/storage';
import { onSyncStateChanged } from '@/main/services/sync/events';
import { isOnline } from '@/main/services/sync/heartbeat';
import { timeboxCountdown } from '@/main/services/timebox/countdown';
import { getSnapshot, getTracking } from '@/main/services/tracking';
import {
    hasDailyBase,
    noteSessionChange,
    reseedDailyMs,
    resetDailyElapsed,
    resetIfNewDay,
    seedDailyMs
} from '@/main/services/tracking/daily-elapsed';
import { alertOfflineSignOutBlocked, alertSignOutBlocked, confirmSignOut } from './confirm';
import { ICON_STATE, getIcons, getLogoIcon } from './icons';
import type { IconState } from './icons';
import { buildTrayMenu } from './menu';
import { buildTrayMenuState } from './menu-state';
import {
    createPopup,
    destroyPopup,
    dismissedByBlurRecently,
    dismissPopup,
    getPopupWebContents,
    hidePopup,
    isPopupVisible,
    pushPopupState,
    setPopupHeight,
    showPopup
} from './popup';
import { clearTaskCache, loadTasks } from './tasks';
import { buildTitle, withLogoGap } from './title';

const TICK_MS = 1000;
const DAY_CHECK_MS = 60_000;
const isMac: boolean = process.platform === 'darwin';

let tray: Tray | null = null;
let ticker: ReturnType<typeof setTimeout> | null = null;
let dayCheck: ReturnType<typeof setInterval> | null = null;
let boundGetWindow: (() => BrowserWindow | null) | null = null;
let boundOpenWindow: (() => void) | null = null;
let seedRequest: Promise<void> | null = null;
let confirmPending = false;
let seedAttempted = new Set<number>();
let unsubscribeFromSyncState: (() => void) | null = null;

function getWindow(): BrowserWindow | null {
    return boundGetWindow ? boundGetWindow() : null;
}

function stopTicker(): void {
    if (!ticker) {
        return;
    }

    clearTimeout(ticker);
    ticker = null;
}

function startTicker(runningSince: number): void {
    if (ticker) {
        return;
    }

    const delay = TICK_MS - ((new TrustedDate().now() - runningSince) % TICK_MS);
    ticker = setTimeout(() => {
        ticker = null;
        refreshDisplay();
    }, delay);
}

function forgetUserState(): void {
    seedAttempted = new Set();
    clearTaskCache();
    resetDailyElapsed();
}

function rollOverDay(): void {
    if (!resetIfNewDay()) {
        return;
    }

    seedAttempted = new Set();
    clearTaskCache();
    emitTrackingStateChanged(getWindow(), getSnapshot());
}

export function handleTimezoneChange(): void {
    forgetUserState();
    emitTrackingStateChanged(getWindow(), getSnapshot());
    refreshDisplay();
    refreshDailyBaseline(null);
}

function retrySeedingOnceOnline(): void {
    if (!isOnline()) {
        return;
    }

    seedAttempted = new Set();
    refreshDisplay();
}

function ensureDailyBase(snapshot: TrackingSnapshot): void {
    const taskId = snapshot.task.id;

    if (seedRequest || hasDailyBase(taskId) || seedAttempted.has(taskId)) {
        return;
    }

    seedAttempted.add(taskId);
    seedRequest = loadTasks(getWindow, snapshot.organizationSlug)
        .then((result) => {
            if (!result.ok) {
                console.error('[tray] daily totals failed', result.error.code);

                return;
            }

            seedDailyMs(result.value, snapshot);
            emitTrackingStateChanged(getWindow(), getSnapshot());
        })
        .finally(() => {
            seedRequest = null;
        });
}

export function refreshDailyBaseline(organizationSlug: string | null): void {
    const slug = getSnapshot()?.organizationSlug ?? getActiveOrganizationSlug();

    if (!slug || (organizationSlug !== null && slug !== organizationSlug)) {
        return;
    }

    clearTaskCache();
    loadTasks(getWindow, slug)
        .then((result) => {
            if (!result.ok) {
                console.error('[tray] daily totals refresh failed', result.error.code);

                return;
            }

            reseedDailyMs(result.value, getSnapshot());
            emitTrackingStateChanged(getWindow(), getSnapshot());
        })
        .catch((error: unknown) => {
            console.error(
                '[tray] daily totals refresh failed',
                error instanceof Error ? error.message : 'unknown error'
            );
        });
}

function refreshDisplay(): void {
    if (!tray) {
        return;
    }

    rollOverDay();

    const snapshot = getSnapshot();
    noteSessionChange(snapshot);

    const state: IconState = snapshot ? snapshot.status : ICON_STATE.idle;

    tray.setImage(isMac ? getLogoIcon() : getIcons()[state]);
    const title = buildTitle(snapshot, timeboxCountdown(snapshot));

    tray.setTitle(isMac ? withLogoGap(title) : title);

    if (state === ICON_STATE.running && snapshot && snapshot.runningSince !== null) {
        startTicker(snapshot.runningSince);
    } else {
        stopTicker();
    }

    if (snapshot) {
        ensureDailyBase(snapshot);

        return;
    }

    if (readSession() === null) {
        forgetUserState();
    }
}

export function refreshTrayTitle(): void {
    refreshDisplay();
}

function handlePauseResume(snapshot: TrackingSnapshot): void {
    const transition = snapshot.status === 'running' ? pauseTrackedSession : resumeTrackedSession;
    const result = transition(getWindow);

    if (!result.ok) {
        console.error('[tray] transition failed', result.error.code);
    }

    refreshDisplay();
}

function handleSwitchTask(task: WorkspaceTask, snapshot: TrackingSnapshot): void {
    const session = getTracking();

    if (!session) {
        return;
    }

    const result = applyTrackingSwitch(
        {
            organizationSlug: snapshot.organizationSlug,
            taskId: task.id,
            taskTitle: task.title,
            projectName: task.project.name
        },
        session.userId,
        getWindow
    );

    if (!result.ok) {
        console.error('[tray] transition failed', result.error.code);
    }

    refreshDisplay();
}

async function handleSignOut(): Promise<void> {
    if (confirmPending) {
        return;
    }

    confirmPending = true;

    try {
        if (!isOnline()) {
            await alertOfflineSignOutBlocked();

            return;
        }

        const snapshot = getSnapshot();

        if (!(await confirmSignOut(snapshot))) {
            return;
        }

        if (snapshot?.status === TRACKING_STATUS.RUNNING) {
            const result = pauseTrackedSession(getWindow);

            if (!result.ok) {
                console.error('[tray] transition failed', result.error.code);

                return;
            }
        }

        const outcome = await attemptSignOut(getWindow);

        if (!outcome.ok) {
            if (outcome.error.code === SIGN_OUT_ERROR_CODE.OFFLINE) {
                await alertOfflineSignOutBlocked();
            } else {
                await alertSignOutBlocked(outcome.error.pendingCount);
            }

            return;
        }

        emitSignedOut(getWindow());
        refreshDisplay();
    } finally {
        confirmPending = false;
    }
}

async function showMenu(): Promise<void> {
    if (!tray) {
        return;
    }

    const menu = await buildTrayMenu(
        getSnapshot(),
        getWindow,
        {
            onPauseResume: handlePauseResume,
            onSwitchTask: handleSwitchTask,
            onOpenWindow: () => boundOpenWindow?.(),
            onSignOut: handleSignOut,
            onQuit: () => app.quit()
        },
        readSession() !== null
    );

    tray.popUpContextMenu(menu);
}

async function currentMenuState() {
    rollOverDay();

    return buildTrayMenuState(getSnapshot(), getWindow, readSession() !== null);
}

async function pushPopupIfVisible(): Promise<void> {
    if (!isPopupVisible()) {
        return;
    }

    pushPopupState(await currentMenuState());
}

async function togglePopup(): Promise<void> {
    if (!tray) {
        return;
    }

    if (isPopupVisible()) {
        dismissPopup();

        return;
    }

    if (readSession() === null) {
        boundOpenWindow?.();

        return;
    }

    if (dismissedByBlurRecently()) {
        return;
    }

    showPopup(tray.getBounds(), await currentMenuState());
}

export function initTray(windowAccessor: () => BrowserWindow | null, openWindow: () => void): Tray {
    boundGetWindow = windowAccessor;
    boundOpenWindow = openWindow;
    tray = new Tray(isMac ? getLogoIcon() : getIcons().idle);
    tray.setToolTip('Chronos');

    if (isMac) {
        createPopup();
        registerTrayHandlers(ipcMain, {
            getPopupWebContents,
            buildState: currentMenuState,
            setHeight: setPopupHeight,
            dismissPopup,
            hidePopup,
            openWindow: () => boundOpenWindow?.(),
            signOut: handleSignOut,
            quit: () => app.quit()
        });
    }

    tray.on('click', isMac ? togglePopup : showMenu);

    setTrayTrackingStateListener(() => {
        refreshDisplay();
        void pushPopupIfVisible();
    });
    unsubscribeFromSyncState = onSyncStateChanged(retrySeedingOnceOnline);
    refreshDisplay();
    // A paused or idle tray has no ticker to roll the day over; an interval (not a midnight timeout) still fires soon after sleep.
    dayCheck = setInterval(refreshDisplay, DAY_CHECK_MS);

    return tray;
}

export { getPopupWebContents };

export function destroyTray(): void {
    stopTicker();

    if (dayCheck) {
        clearInterval(dayCheck);
    }

    dayCheck = null;

    if (isMac) {
        destroyPopup();
        unregisterTrayHandlers(ipcMain);
    }

    setTrayTrackingStateListener(null);
    unsubscribeFromSyncState?.();
    unsubscribeFromSyncState = null;

    if (tray) {
        tray.destroy();
        tray = null;
    }

    boundGetWindow = null;
    boundOpenWindow = null;
    seedRequest = null;
    confirmPending = false;
    forgetUserState();
}
