import type { BrowserWindow } from 'electron';
import { AUTH_ERROR_CODE } from '../../contracts/auth';

export function emitSessionInvalidated(win: BrowserWindow | null): void {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('auth:on-session-invalidated', {
        reason: AUTH_ERROR_CODE.SESSION_EXPIRED
    });
}
