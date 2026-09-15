import type { BrowserWindow } from 'electron';
import type { TrackingSnapshot } from '../../contracts/tracking';
import { AUTH_ERROR_CODE } from '../../contracts/auth';
import type { ScreenshotWarning } from '../../contracts/screenshots';
import type { IdlePrompt } from '../../contracts/idle';

export function emitSessionInvalidated(win: BrowserWindow | null): void {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('auth:on-session-invalidated', {
        reason: AUTH_ERROR_CODE.SESSION_EXPIRED
    });
}

export function emitTrackingStateChanged(
    win: BrowserWindow | null,
    snapshot: TrackingSnapshot | null
): void {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('tracking:on-state-changed', snapshot);
}

export function emitScreenshotCaptureWarning(
    win: BrowserWindow | null,
    warning: ScreenshotWarning | null
): void {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('screenshot:on-capture-warning', warning);
}

export function emitIdlePrompt(win: BrowserWindow | null, prompt: IdlePrompt | null): void {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('idle:on-prompt-changed', prompt);
}
