import { app, BrowserWindow, powerMonitor, screen } from 'electron';
import type { Rectangle, WebContents } from 'electron';
import { resolve } from 'path';
import { pathToFileURL } from 'url';
import { TRAY_FLYOUT_GAP, TRAY_FLYOUT_MAX_DEPTH, TRAY_FLYOUT_WIDTH } from '@/contracts/tray';
import type { TrayMenuState, TrayShownInfo } from '@/contracts/tray';
import { send } from '@/main/ipc/send';
import { computeFlyoutBounds, computePopupBounds, pickFlyoutSide } from './popup-position';
import type { FlyoutSide } from './popup-position';

const CARD_WIDTH = 320;
const SHADOW_INSET_X = 12;
const POPUP_WIDTH = CARD_WIDTH + 2 * SHADOW_INSET_X;
const POPUP_INITIAL_HEIGHT = 200;
const BLUR_DISMISS_GRACE_MS = 200;
const FLYOUT_COLUMN_WIDTH = TRAY_FLYOUT_WIDTH + TRAY_FLYOUT_GAP;

interface HandedBackWindow {
    win: BrowserWindow;
    devToolsOpened: boolean;
}

let popup: BrowserWindow | null = null;
let anchor: Rectangle | null = null;
let blurDismissedAt = 0;
let chronosWasActive = false;
let activatedSinceShown = false;
let handedBackWindows: HandedBackWindow[] = [];
let flyoutDepth = 0;
let flyoutSide: FlyoutSide = 'right';

function entryUrl(): string {
    if (process.env.NODE_ENV === 'development') {
        return `http://localhost:${process.env.DEV_SERVER_PORT ?? '5174'}/tray.html`;
    }

    return pathToFileURL(resolve(__dirname, 'app/tray.html')).href;
}

function stripUrlSuffix(url: string): string {
    return url.split('#')[0].split('?')[0];
}

function workAreaFor(bounds: Rectangle): Rectangle {
    return screen.getDisplayNearestPoint({
        x: Math.round(bounds.x + bounds.width / 2),
        y: Math.round(bounds.y + bounds.height / 2)
    }).workArea;
}

function cardBoundsAt(trayBounds: Rectangle, height: number): Rectangle {
    return computePopupBounds(trayBounds, { width: POPUP_WIDTH, height }, workAreaFor(trayBounds));
}

function placeAt(win: BrowserWindow, trayBounds: Rectangle, height: number): void {
    win.setBounds(
        computeFlyoutBounds(
            cardBoundsAt(trayBounds, height),
            FLYOUT_COLUMN_WIDTH,
            flyoutDepth,
            flyoutSide,
            workAreaFor(trayBounds)
        )
    );
}

function restoreHandedBackWindows(): void {
    const windows = handedBackWindows;

    handedBackWindows = [];

    for (const { win, devToolsOpened } of windows) {
        if (win.isDestroyed()) continue;

        win.show();

        if (devToolsOpened) win.webContents.openDevTools({ mode: 'detach', activate: false });
    }
}

function handleAppActivated(): void {
    if (isPopupVisible()) {
        activatedSinceShown = true;
        return;
    }

    restoreHandedBackWindows();
}

function dismissOnSystemEvent(): void {
    hidePopup();
}

export function createPopup(): void {
    if (popup && !popup.isDestroyed()) return;

    const win = new BrowserWindow({
        width: POPUP_WIDTH,
        height: POPUP_INITIAL_HEIGHT,
        show: false,
        frame: false,
        transparent: true,
        hasShadow: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        type: 'panel',
        webPreferences: {
            preload: resolve(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
            backgroundThrottling: false
        }
    });

    const entry = entryUrl();

    win.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true,
        skipTransformProcessType: true
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, url) => {
        if (stripUrlSuffix(url) !== stripUrlSuffix(entry)) event.preventDefault();
    });
    win.on('blur', () => {
        if (!win.isVisible()) return;

        blurDismissedAt = Date.now();
        flyoutDepth = 0;
        win.hide();
    });
    app.on('did-become-active', handleAppActivated);
    screen.on('display-metrics-changed', dismissOnSystemEvent);
    powerMonitor.on('lock-screen', dismissOnSystemEvent);

    void win.loadURL(entry);
    popup = win;
}

export function getPopupWebContents(): WebContents | null {
    return popup && !popup.isDestroyed() ? popup.webContents : null;
}

export function isPopupVisible(): boolean {
    return popup !== null && !popup.isDestroyed() && popup.isVisible();
}

export function dismissedByBlurRecently(): boolean {
    return Date.now() - blurDismissedAt < BLUR_DISMISS_GRACE_MS;
}

export function showPopup(trayBounds: Rectangle, state: TrayMenuState): void {
    if (!popup || popup.isDestroyed()) return;

    const height = popup.getBounds().height;

    chronosWasActive = BrowserWindow.getAllWindows().some(
        (other) => other !== popup && !other.isDestroyed() && other.isFocused()
    );
    activatedSinceShown = false;

    if (app.isHidden()) app.show();

    anchor = trayBounds;
    flyoutDepth = 0;
    flyoutSide = pickFlyoutSide(
        cardBoundsAt(trayBounds, height),
        workAreaFor(trayBounds),
        TRAY_FLYOUT_MAX_DEPTH * FLYOUT_COLUMN_WIDTH
    );
    placeAt(popup, trayBounds, height);
    send(popup, 'tray:on-menu-state', state);
    send<TrayShownInfo>(popup, 'tray:on-shown', { flyoutSide });
    popup.show();
}

export function setPopupFlyouts(depth: number): void {
    flyoutDepth = depth;

    if (!popup || popup.isDestroyed() || !anchor) return;

    placeAt(popup, anchor, popup.getBounds().height);
}

export function pushPopupState(state: TrayMenuState): void {
    if (!isPopupVisible()) return;

    send(popup, 'tray:on-menu-state', state);
}

export function setPopupHeight(height: number): void {
    if (!popup || popup.isDestroyed()) return;

    if (anchor) {
        placeAt(popup, anchor, height);
        return;
    }

    popup.setBounds({ ...popup.getBounds(), height });
}

export function hidePopup(): void {
    flyoutDepth = 0;

    if (isPopupVisible()) popup?.hide();
}

export function dismissPopup(): void {
    const handAppBack = activatedSinceShown && !chronosWasActive;

    if (handAppBack) {
        const remembered = new Map(handedBackWindows.map((entry) => [entry.win, entry]));

        for (const win of BrowserWindow.getAllWindows()) {
            if (win === popup || win.isDestroyed() || !win.isVisible()) continue;

            remembered.set(win, { win, devToolsOpened: win.webContents.isDevToolsOpened() });
        }

        handedBackWindows = [...remembered.values()].filter((entry) => !entry.win.isDestroyed());

        for (const { win, devToolsOpened } of handedBackWindows) {
            if (!win.isVisible()) continue;

            if (devToolsOpened) win.webContents.closeDevTools();

            win.hide();
        }
    }

    hidePopup();

    if (handAppBack) app.hide();
}

export function destroyPopup(): void {
    app.removeListener('did-become-active', handleAppActivated);
    screen.removeListener('display-metrics-changed', dismissOnSystemEvent);
    powerMonitor.removeListener('lock-screen', dismissOnSystemEvent);

    if (popup && !popup.isDestroyed()) popup.destroy();

    popup = null;
    anchor = null;
    blurDismissedAt = 0;
    flyoutDepth = 0;
    handedBackWindows = [];
}
