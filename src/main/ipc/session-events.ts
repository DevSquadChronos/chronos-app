import type { BrowserWindow } from 'electron';

export function emitSessionInvalidated(win: BrowserWindow | null): void {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('auth:on-session-invalidated', { reason: 'session_expired' });
}
