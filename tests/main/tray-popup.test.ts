import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { TrayMenuState } from '@/contracts/tray';

type Listener = (...args: unknown[]) => void;

class FakeWebContents {
    listeners: Record<string, Listener> = {};
    sent: Array<{ channel: string; payload: unknown }> = [];
    windowOpenHandler: (() => { action: string }) | null = null;
    loadedUrl: string | null = null;
    devToolsOpened = false;
    isDevToolsOpened = vi.fn(() => this.devToolsOpened);
    closeDevTools = vi.fn(() => {
        this.devToolsOpened = false;
    });
    openDevTools = vi.fn(() => {
        this.devToolsOpened = true;
    });

    on = vi.fn((event: string, listener: Listener) => {
        this.listeners[event] = listener;
    });
    setWindowOpenHandler = vi.fn((handler: () => { action: string }) => {
        this.windowOpenHandler = handler;
    });
    send = vi.fn((channel: string, payload: unknown) => {
        this.sent.push({ channel, payload });
    });
}

class FakeWindow {
    static last: FakeWindow | null = null;
    static all: FakeWindow[] = [];
    static getAllWindows(): FakeWindow[] {
        return FakeWindow.all;
    }
    focused = false;
    options: Record<string, unknown>;
    webContents = new FakeWebContents();
    listeners: Record<string, Listener> = {};
    visible = false;
    destroyed = false;
    bounds = { x: 0, y: 0, width: 344, height: 200 };

    constructor(options: Record<string, unknown>) {
        this.options = options;
        FakeWindow.last = this;
        FakeWindow.all.push(this);
    }

    on = vi.fn((event: string, listener: Listener) => {
        this.listeners[event] = listener;
    });
    loadURL = vi.fn((url: string) => {
        this.webContents.loadedUrl = url;
        return Promise.resolve();
    });
    setVisibleOnAllWorkspaces = vi.fn();
    setBounds = vi.fn((bounds: typeof this.bounds) => {
        this.bounds = bounds;
    });
    getBounds = vi.fn(() => this.bounds);
    show = vi.fn(() => {
        this.visible = true;
    });
    hide = vi.fn(() => {
        this.visible = false;
    });
    isVisible = vi.fn(() => this.visible);
    isFocused = vi.fn(() => this.focused);
    isDestroyed = vi.fn(() => this.destroyed);
    destroy = vi.fn(() => {
        this.destroyed = true;
    });
}

const screenListeners: Record<string, Listener> = {};
const appListeners: Record<string, Listener> = {};
const appMock = {
    on: vi.fn((event: string, listener: Listener) => {
        appListeners[event] = listener;
    }),
    removeListener: vi.fn((event: string) => {
        delete appListeners[event];
    }),
    hide: vi.fn(),
    show: vi.fn(),
    isHidden: vi.fn(() => false)
};
const powerListeners: Record<string, Listener> = {};
const workArea = { x: 0, y: 25, width: 1440, height: 875 };

vi.mock('electron', () => ({
    app: appMock,
    BrowserWindow: FakeWindow,
    screen: {
        getDisplayNearestPoint: vi.fn(() => ({ workArea })),
        on: vi.fn((event: string, listener: Listener) => {
            screenListeners[event] = listener;
        }),
        removeListener: vi.fn((event: string) => {
            delete screenListeners[event];
        })
    },
    powerMonitor: {
        on: vi.fn((event: string, listener: Listener) => {
            powerListeners[event] = listener;
        }),
        removeListener: vi.fn((event: string) => {
            delete powerListeners[event];
        })
    }
}));

const state: TrayMenuState = {
    signedIn: true,
    status: 'idle',
    organizationSlug: null,
    trackedTaskId: null,
    tasksUnavailable: false,
    projects: []
};

const trayBounds = { x: 700, y: 0, width: 24, height: 24 };

async function load() {
    vi.resetModules();
    return import('@/main/native/tray/popup');
}

describe('tray popup window', () => {
    beforeEach(() => {
        FakeWindow.last = null;
        FakeWindow.all = [];
        for (const key of Object.keys(appListeners)) delete appListeners[key];
        for (const fn of [appMock.on, appMock.removeListener, appMock.hide, appMock.show]) {
            fn.mockClear();
        }
        appMock.isHidden.mockReset().mockReturnValue(false);
        for (const key of Object.keys(screenListeners)) delete screenListeners[key];
        for (const key of Object.keys(powerListeners)) delete powerListeners[key];
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-10-05T10:00:00Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('creates one hidden, frameless, transparent window with the secure web preferences', async () => {
        const popup = await load();

        popup.createPopup();

        const options = FakeWindow.last!.options as {
            show: boolean;
            frame: boolean;
            transparent: boolean;
            hasShadow: boolean;
            width: number;
            webPreferences: Record<string, unknown>;
        };
        expect(options.show).toBe(false);
        expect(options.frame).toBe(false);
        expect(options.transparent).toBe(true);
        expect(options.hasShadow).toBe(false);
        expect(options.width).toBe(344);
        expect(options.webPreferences.contextIsolation).toBe(true);
        expect(options.webPreferences.nodeIntegration).toBe(false);
        expect(options.webPreferences.preload).toMatch(/preload\.cjs$/);
    });

    it('joins all workspaces without transforming the process type so the Dock icon stays', async () => {
        const popup = await load();

        popup.createPopup();

        expect(FakeWindow.last!.setVisibleOnAllWorkspaces).toHaveBeenCalledWith(true, {
            visibleOnFullScreen: true,
            skipTransformProcessType: true
        });
    });

    it('does not create a second window while one is alive', async () => {
        const popup = await load();

        popup.createPopup();
        const first = FakeWindow.last;
        popup.createPopup();

        expect(FakeWindow.last).toBe(first);
    });

    it('loads only the tray entry', async () => {
        const popup = await load();

        popup.createPopup();

        expect(FakeWindow.last!.webContents.loadedUrl).toMatch(/tray\.html$/);
    });

    it('denies window opens and blocks navigation away from the tray entry', async () => {
        const popup = await load();
        popup.createPopup();
        const contents = FakeWindow.last!.webContents;
        const entry = contents.loadedUrl!;

        expect(contents.windowOpenHandler!()).toEqual({ action: 'deny' });

        const foreign = { preventDefault: vi.fn() };
        contents.listeners['will-navigate'](foreign, 'https://example.com/');
        expect(foreign.preventDefault).toHaveBeenCalled();

        const same = { preventDefault: vi.fn() };
        contents.listeners['will-navigate'](same, `${entry}#reload`);
        expect(same.preventDefault).not.toHaveBeenCalled();
    });

    it('sends state and shown, positions under the icon, then shows', async () => {
        const popup = await load();
        popup.createPopup();
        const win = FakeWindow.last!;

        popup.showPopup(trayBounds, state);

        expect(win.webContents.sent).toEqual([
            { channel: 'tray:on-menu-state', payload: state },
            { channel: 'tray:on-shown', payload: { flyoutSide: 'right' } }
        ]);
        expect(win.setBounds).toHaveBeenCalledWith({ x: 540, y: 28, width: 344, height: 200 });
        expect(win.show).toHaveBeenCalled();
        expect(popup.isPopupVisible()).toBe(true);
    });

    it('widens toward the free side by one column per level and keeps the card in place', async () => {
        const popup = await load();
        popup.createPopup();
        const win = FakeWindow.last!;
        popup.showPopup(trayBounds, state);

        popup.setPopupFlyouts(1);
        expect(win.setBounds).toHaveBeenLastCalledWith({
            x: 540,
            y: 28,
            width: 344 + 228,
            height: 200
        });

        popup.setPopupFlyouts(2);
        expect(win.setBounds).toHaveBeenLastCalledWith({
            x: 540,
            y: 28,
            width: 344 + 456,
            height: 200
        });

        popup.setPopupFlyouts(0);
        expect(win.setBounds).toHaveBeenLastCalledWith({ x: 540, y: 28, width: 344, height: 200 });
    });

    it('opens the flyouts to the left near the right screen edge and moves x so the card stays', async () => {
        const popup = await load();
        popup.createPopup();
        const win = FakeWindow.last!;

        popup.showPopup({ x: 1400, y: 0, width: 24, height: 24 }, state);

        expect(win.webContents.sent.at(-1)).toEqual({
            channel: 'tray:on-shown',
            payload: { flyoutSide: 'left' }
        });

        popup.setPopupFlyouts(2);

        expect(win.setBounds).toHaveBeenLastCalledWith({
            x: 1088 - 456,
            y: 28,
            width: 344 + 456,
            height: 200
        });
    });

    it('keeps the flyout width when the content height changes', async () => {
        const popup = await load();
        popup.createPopup();
        const win = FakeWindow.last!;
        popup.showPopup(trayBounds, state);
        popup.setPopupFlyouts(1);

        popup.setPopupHeight(400);

        expect(win.setBounds).toHaveBeenLastCalledWith({
            x: 540,
            y: 28,
            width: 344 + 228,
            height: 400
        });
    });

    it('resets the flyout depth when hidden', async () => {
        const popup = await load();
        popup.createPopup();
        const win = FakeWindow.last!;
        popup.showPopup(trayBounds, state);
        popup.setPopupFlyouts(2);

        popup.hidePopup();
        popup.showPopup(trayBounds, state);

        expect(win.setBounds).toHaveBeenLastCalledWith({ x: 540, y: 28, width: 344, height: 200 });
    });

    it('hands the app back to the previous one after an action when the popup click activated Chronos', async () => {
        const popup = await load();
        popup.createPopup();
        const win = FakeWindow.last!;
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();

        popup.dismissPopup();

        expect(win.hide).toHaveBeenCalledTimes(1);
        expect(appMock.hide).toHaveBeenCalledTimes(1);
        expect(win.hide.mock.invocationCallOrder[0]).toBeLessThan(
            appMock.hide.mock.invocationCallOrder[0]
        );
    });

    it('does not hide the app when the popup was dismissed without activating it', async () => {
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);

        popup.dismissPopup();

        expect(appMock.hide).not.toHaveBeenCalled();
    });

    it('does not hide the app when Chronos was already the active app before the popup opened', async () => {
        const mainWindow = new FakeWindow({});
        mainWindow.focused = true;
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();

        popup.dismissPopup();

        expect(appMock.hide).not.toHaveBeenCalled();
    });

    it('forgets an earlier activation when the popup is shown again', async () => {
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();
        popup.dismissPopup();
        appMock.hide.mockClear();

        popup.showPopup(trayBounds, state);
        popup.dismissPopup();

        expect(appMock.hide).not.toHaveBeenCalled();
    });

    it('never hides the app for a plain hide or a blur dismissal', async () => {
        const popup = await load();
        popup.createPopup();
        const win = FakeWindow.last!;
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();

        popup.hidePopup();
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();
        win.listeners['blur']();

        expect(appMock.hide).not.toHaveBeenCalled();
    });

    it('hides the other visible windows before handing the app back so unhiding the app later cannot revive them', async () => {
        const mainWindow = new FakeWindow({});
        mainWindow.visible = true;
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();

        popup.dismissPopup();

        expect(mainWindow.visible).toBe(false);
        expect(mainWindow.hide.mock.invocationCallOrder[0]).toBeLessThan(
            appMock.hide.mock.invocationCallOrder[0]
        );
    });

    it('leaves the other windows alone when the app is not handed back', async () => {
        const mainWindow = new FakeWindow({});
        mainWindow.visible = true;
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);

        popup.dismissPopup();

        expect(mainWindow.hide).not.toHaveBeenCalled();
        expect(mainWindow.visible).toBe(true);
    });

    it('keeps the other windows hidden when the popup is opened again after a hand-back', async () => {
        const mainWindow = new FakeWindow({});
        mainWindow.visible = true;
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();
        popup.dismissPopup();
        appMock.isHidden.mockReturnValue(true);

        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();

        expect(mainWindow.show).not.toHaveBeenCalled();
        expect(mainWindow.visible).toBe(false);
    });

    it('brings the windows it hid back when the user activates Chronos again', async () => {
        const mainWindow = new FakeWindow({});
        mainWindow.visible = true;
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();
        popup.dismissPopup();

        appListeners['did-become-active']();

        expect(mainWindow.show).toHaveBeenCalledTimes(1);
        expect(mainWindow.visible).toBe(true);

        appListeners['did-become-active']();

        expect(mainWindow.show).toHaveBeenCalledTimes(1);
    });

    it('closes a detached DevTools window of a hidden window and reopens it on real activation', async () => {
        const mainWindow = new FakeWindow({});
        mainWindow.visible = true;
        mainWindow.webContents.devToolsOpened = true;
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();

        popup.dismissPopup();

        expect(mainWindow.webContents.closeDevTools).toHaveBeenCalledTimes(1);
        expect(mainWindow.webContents.closeDevTools.mock.invocationCallOrder[0]).toBeLessThan(
            appMock.hide.mock.invocationCallOrder[0]
        );

        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();

        expect(mainWindow.webContents.openDevTools).not.toHaveBeenCalled();

        popup.hidePopup();
        appListeners['did-become-active']();

        expect(mainWindow.webContents.openDevTools).toHaveBeenCalledWith({
            mode: 'detach',
            activate: false
        });
    });

    it('does not open DevTools for a window that had none', async () => {
        const mainWindow = new FakeWindow({});
        mainWindow.visible = true;
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();
        popup.dismissPopup();

        appListeners['did-become-active']();

        expect(mainWindow.webContents.closeDevTools).not.toHaveBeenCalled();
        expect(mainWindow.webContents.openDevTools).not.toHaveBeenCalled();
    });

    it('keeps the windows of an earlier hand-back when the app is handed back again', async () => {
        const mainWindow = new FakeWindow({});
        mainWindow.visible = true;
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();
        popup.dismissPopup();

        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();
        popup.dismissPopup();
        appListeners['did-become-active']();

        expect(mainWindow.show).toHaveBeenCalledTimes(1);
        expect(mainWindow.visible).toBe(true);
    });

    it('keeps the DevTools state of an earlier hand-back when the app is handed back again', async () => {
        const mainWindow = new FakeWindow({});
        mainWindow.visible = true;
        mainWindow.webContents.devToolsOpened = true;
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();
        popup.dismissPopup();

        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();
        popup.dismissPopup();
        appListeners['did-become-active']();

        expect(mainWindow.webContents.openDevTools).toHaveBeenCalledTimes(1);
    });

    it('does not bring back a window that was destroyed meanwhile', async () => {
        const mainWindow = new FakeWindow({});
        mainWindow.visible = true;
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();
        popup.dismissPopup();
        mainWindow.destroyed = true;

        appListeners['did-become-active']();

        expect(mainWindow.show).not.toHaveBeenCalled();
    });

    it('forgets the hidden windows on destroy', async () => {
        const mainWindow = new FakeWindow({});
        mainWindow.visible = true;
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);
        appListeners['did-become-active']();
        popup.dismissPopup();
        const listener = appListeners['did-become-active'];

        popup.destroyPopup();
        listener();

        expect(mainWindow.show).not.toHaveBeenCalled();
    });

    it('unhides a hidden app without focusing it before showing the popup', async () => {
        appMock.isHidden.mockReturnValue(true);
        const popup = await load();
        popup.createPopup();
        const win = FakeWindow.last!;

        popup.showPopup(trayBounds, state);

        expect(appMock.show).toHaveBeenCalledTimes(1);
        expect(appMock.show.mock.invocationCallOrder[0]).toBeLessThan(
            win.show.mock.invocationCallOrder[0]
        );
    });

    it('listens for app activation only while the popup exists', async () => {
        const popup = await load();

        popup.createPopup();
        expect(appMock.on).toHaveBeenCalledWith('did-become-active', expect.any(Function));

        popup.destroyPopup();
        expect(appMock.removeListener).toHaveBeenCalledWith(
            'did-become-active',
            expect.any(Function)
        );
    });

    it('hides on blur and reports the blur dismissal for 200 ms only', async () => {
        const popup = await load();
        popup.createPopup();
        const win = FakeWindow.last!;
        popup.showPopup(trayBounds, state);

        win.listeners['blur']();

        expect(win.visible).toBe(false);
        expect(popup.dismissedByBlurRecently()).toBe(true);

        vi.advanceTimersByTime(201);

        expect(popup.dismissedByBlurRecently()).toBe(false);
    });

    it('an explicit hide is not treated as a blur dismissal', async () => {
        const popup = await load();
        popup.createPopup();
        popup.showPopup(trayBounds, state);

        popup.hidePopup();

        expect(popup.isPopupVisible()).toBe(false);
        expect(popup.dismissedByBlurRecently()).toBe(false);
    });

    it('hides on lock-screen and display-metrics-changed', async () => {
        const popup = await load();
        popup.createPopup();
        const win = FakeWindow.last!;

        popup.showPopup(trayBounds, state);
        powerListeners['lock-screen']();
        expect(win.visible).toBe(false);

        popup.showPopup(trayBounds, state);
        screenListeners['display-metrics-changed']();
        expect(win.visible).toBe(false);
    });

    it('pushes state only while visible', async () => {
        const popup = await load();
        popup.createPopup();
        const win = FakeWindow.last!;

        popup.pushPopupState(state);
        expect(win.webContents.sent).toEqual([]);

        popup.showPopup(trayBounds, state);
        win.webContents.sent.length = 0;
        popup.pushPopupState(state);

        expect(win.webContents.sent).toEqual([{ channel: 'tray:on-menu-state', payload: state }]);
    });

    it('resizes within the work area and keeps the anchor', async () => {
        const popup = await load();
        popup.createPopup();
        const win = FakeWindow.last!;
        popup.showPopup(trayBounds, state);

        popup.setPopupHeight(400);

        expect(win.setBounds).toHaveBeenLastCalledWith({ x: 540, y: 28, width: 344, height: 400 });
    });

    it('exposes its web contents and clears everything on destroy', async () => {
        const popup = await load();
        popup.createPopup();
        const win = FakeWindow.last!;

        expect(popup.getPopupWebContents()).toBe(win.webContents);

        popup.destroyPopup();

        expect(win.destroy).toHaveBeenCalled();
        expect(popup.getPopupWebContents()).toBeNull();
        expect(popup.isPopupVisible()).toBe(false);
        expect(screenListeners['display-metrics-changed']).toBeUndefined();
        expect(powerListeners['lock-screen']).toBeUndefined();
    });
});
