import { beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (...args: unknown[]) => void;

class FakeWebContents {
    listeners: Record<string, Listener> = {};
    mainFrame = {};
    windowOpenHandler: (() => { action: string }) | null = null;

    on = vi.fn((event: string, listener: Listener) => {
        this.listeners[event] = listener;
    });
    setWindowOpenHandler = vi.fn((handler: () => { action: string }) => {
        this.windowOpenHandler = handler;
    });
}

class FakeWindow {
    static all: FakeWindow[] = [];
    options: Record<string, unknown>;
    webContents = new FakeWebContents();
    listeners: Record<string, Listener> = {};
    destroyed = false;
    minimized = false;
    loadedUrl: string | null = null;
    bounds = { x: 100, y: 100, width: 428, height: 480 };

    constructor(options: Record<string, unknown>) {
        this.options = options;
        FakeWindow.all.push(this);
    }

    once = vi.fn((event: string, listener: Listener) => {
        this.listeners[event] = listener;
    });
    on = vi.fn((event: string, listener: Listener) => {
        this.listeners[event] = listener;
    });
    loadURL = vi.fn((url: string) => {
        this.loadedUrl = url;

        return Promise.resolve();
    });
    visible = false;
    show = vi.fn(() => {
        this.visible = true;
    });
    isVisible = vi.fn(() => this.visible);
    focus = vi.fn();
    restore = vi.fn();
    isMinimized = vi.fn(() => this.minimized);
    isDestroyed = vi.fn(() => this.destroyed);
    getBounds = vi.fn(() => this.bounds);
    setBounds = vi.fn((bounds: typeof this.bounds) => {
        this.bounds = bounds;
    });
}

vi.mock('electron', () => ({ BrowserWindow: FakeWindow }));

async function load() {
    vi.resetModules();

    return import('@/main/native/about/window');
}

describe('about window (DTT-374)', () => {
    beforeEach(() => {
        FakeWindow.all = [];
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('creates one frameless, transparent, fixed window with the secure web preferences', async () => {
        const about = await load();

        about.showAboutWindow();

        expect(FakeWindow.all).toHaveLength(1);

        const { options } = FakeWindow.all[0];

        expect(options).toMatchObject({
            frame: false,
            transparent: true,
            hasShadow: false,
            resizable: false,
            minimizable: false,
            maximizable: false,
            fullscreenable: false,
            show: false
        });
        expect(options.webPreferences).toMatchObject({
            preload: expect.stringMatching(/about-preload\.cjs$/),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
        });
        expect(options.webPreferences).toMatchObject({ webSecurity: true });
    });

    it('stays hidden until the renderer reports its first height', async () => {
        const about = await load();

        about.showAboutWindow();

        expect(FakeWindow.all[0].show).not.toHaveBeenCalled();

        about.setAboutHeight(300);

        expect(FakeWindow.all[0].show).toHaveBeenCalledTimes(1);
    });

    it('shows after the fallback delay when no height report arrives', async () => {
        vi.useFakeTimers();

        try {
            const about = await load();

            about.showAboutWindow();
            vi.advanceTimersByTime(999);

            expect(FakeWindow.all[0].show).not.toHaveBeenCalled();

            vi.advanceTimersByTime(1);

            expect(FakeWindow.all[0].show).toHaveBeenCalledTimes(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it('focuses the open window instead of creating a second one', async () => {
        const about = await load();

        about.showAboutWindow();
        about.showAboutWindow();

        expect(FakeWindow.all).toHaveLength(1);
        expect(FakeWindow.all[0].focus).toHaveBeenCalled();
    });

    it('creates a new window after the previous one closed', async () => {
        const about = await load();

        about.showAboutWindow();
        FakeWindow.all[0].listeners.closed();

        expect(about.getAboutWebContents()).toBeNull();

        about.showAboutWindow();

        expect(FakeWindow.all).toHaveLength(2);
    });

    it('exposes the web contents only while the window is open', async () => {
        const about = await load();

        expect(about.getAboutWebContents()).toBeNull();

        about.showAboutWindow();

        expect(about.getAboutWebContents()).toBe(FakeWindow.all[0].webContents);
    });

    it('loads the about entry from the dev server in development', async () => {
        vi.stubEnv('NODE_ENV', 'development');
        vi.stubEnv('DEV_SERVER_PORT', '5999');

        const about = await load();

        about.showAboutWindow();

        expect(FakeWindow.all[0].loadedUrl).toBe('http://localhost:5999/about.html');
        vi.unstubAllEnvs();
    });

    it('loads the bundled about.html outside development', async () => {
        vi.stubEnv('NODE_ENV', 'production');

        const about = await load();

        about.showAboutWindow();

        expect(FakeWindow.all[0].loadedUrl).toMatch(/^file:\/\/.*\/app\/about\.html$/);
        vi.unstubAllEnvs();
    });

    it('denies new windows and blocks navigation away from the entry', async () => {
        const about = await load();

        about.showAboutWindow();

        const { webContents, loadedUrl } = FakeWindow.all[0];

        expect(webContents.windowOpenHandler?.()).toEqual({ action: 'deny' });

        const blocked = { preventDefault: vi.fn() };
        webContents.listeners['will-navigate'](blocked, 'https://example.com/');

        expect(blocked.preventDefault).toHaveBeenCalled();

        const allowed = { preventDefault: vi.fn() };
        webContents.listeners['will-navigate'](allowed, `${loadedUrl}#x`);

        expect(allowed.preventDefault).not.toHaveBeenCalled();
    });

    it.each(['will-navigate', 'will-redirect'])('blocks %s away from the entry', async (event) => {
        const about = await load();

        about.showAboutWindow();

        const { webContents, loadedUrl } = FakeWindow.all[0];
        const blocked = { preventDefault: vi.fn() };

        webContents.listeners[event](blocked, 'https://example.com/');

        expect(blocked.preventDefault).toHaveBeenCalled();

        const allowed = { preventDefault: vi.fn() };

        webContents.listeners[event](allowed, loadedUrl);

        expect(allowed.preventDefault).not.toHaveBeenCalled();
    });

    it('blocks subframe navigation away from the entry', async () => {
        const about = await load();

        about.showAboutWindow();

        const { webContents, loadedUrl } = FakeWindow.all[0];
        const blocked = { url: 'https://example.com/', preventDefault: vi.fn() };

        webContents.listeners['will-frame-navigate'](blocked);

        expect(blocked.preventDefault).toHaveBeenCalled();

        const allowed = { url: loadedUrl, preventDefault: vi.fn() };

        webContents.listeners['will-frame-navigate'](allowed);

        expect(allowed.preventDefault).not.toHaveBeenCalled();
    });

    it('resizes to the content height at the fixed width, clamped to the bounds', async () => {
        const about = await load();

        about.showAboutWindow();
        about.setAboutHeight(300);

        expect(FakeWindow.all[0].setBounds).toHaveBeenLastCalledWith({
            x: 100,
            y: 100,
            width: 428,
            height: 300
        });

        about.setAboutHeight(99999);

        expect(FakeWindow.all[0].bounds.height).toBe(2000);

        about.setAboutHeight(0);

        expect(FakeWindow.all[0].bounds.height).toBe(1);
    });

    it('ignores a resize when no window is open', async () => {
        const about = await load();

        expect(() => about.setAboutHeight(300)).not.toThrow();
    });
});
