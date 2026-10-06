import type { BrowserWindow } from 'electron';
import { AUTH_ERROR_CODE } from '@/contracts/auth';
import { send } from './send';

export function emitSignedOut(win: BrowserWindow | null): void {
    send(win, 'auth:on-signed-out', null);
}

export function emitSessionInvalidated(win: BrowserWindow | null): void {
    send(win, 'auth:on-session-invalidated', { reason: AUTH_ERROR_CODE.SESSION_EXPIRED });
}
