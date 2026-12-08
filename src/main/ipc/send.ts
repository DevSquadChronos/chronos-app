import type { BrowserWindow } from 'electron';

export function send<T>(win: BrowserWindow | null, channel: string, payload: T): void {
    if (!win || win.isDestroyed()) {
        return;
    }

    win.webContents.send(channel, payload);
}
