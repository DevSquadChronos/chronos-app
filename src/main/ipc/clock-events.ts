import type { BrowserWindow, WebContents } from 'electron';

export function emitClockChanged(win: BrowserWindow | null, popup: WebContents | null): void {
    if (win && !win.isDestroyed()) {
        win.webContents.send('clock:on-changed');
    }

    if (popup && !popup.isDestroyed()) {
        popup.send('clock:on-changed');
    }
}
