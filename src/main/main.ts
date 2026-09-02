import { app, BrowserWindow, ipcMain } from 'electron';
import { resolve } from 'path';

const isDev: boolean = process.env.NODE_ENV === 'development';
const isMac: boolean = process.platform === 'darwin';
const devServerPort: string = process.env.DEV_SERVER_PORT ?? '5174';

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

    win.once('ready-to-show', () => win.show());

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

    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (!isMac) {
        app.quit();
    }
});
