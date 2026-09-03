import { app, BrowserWindow, ipcMain } from 'electron';
import { resolve } from 'path';
import { registerAuthHandlers, revalidateSessionOnResume } from './auth/ipc-handlers';
import { handleSecondInstanceArgv, registerGoogleCallbackProtocol } from './auth/google-oauth';

const isDev: boolean = process.env.NODE_ENV === 'development';
const isMac: boolean = process.platform === 'darwin';
const devServerPort: string = process.env.DEV_SERVER_PORT ?? '5174';

let mainWindow: BrowserWindow | null = null;

// Google sign-in's deep-link callback (`dtt-app://auth/callback`) launches a
// second instance on Windows/Linux; forward its argv to the running instance
// instead of spawning a duplicate window (google-oauth.ts).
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
        width: 690,
        height: 700,
        show: false,
        resizable: true,
        fullscreenable: false,
        titleBarStyle: isMac ? 'hiddenInset' : 'default',
        trafficLightPosition: { x: 16, y: 16 },
        webPreferences: {
            preload: resolve(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false
        }
    });

    // Google sign-in introduces shell.openExternal — deny any renderer-driven
    // window.open/new-window navigation so it can't be repurposed as an
    // embedded auth surface (plan.md Security Review, MEDIUM finding).
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    win.once('ready-to-show', () => win.show());

    // Session validity is checked on launch/resume only, never polled
    // (plan.md Performance Goals) — re-validate whenever the window regains
    // focus so a server-side revocation is caught promptly (FR-010).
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

app.whenReady().then(() => {
    ipcMain.handle('app:info', () => ({
        name: app.getName(),
        version: app.getVersion(),
        platform: process.platform
    }));

    registerAuthHandlers(ipcMain);
    registerGoogleCallbackProtocol();

    mainWindow = createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            mainWindow = createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (!isMac) {
        app.quit();
    }
});
