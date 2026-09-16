import type { BrowserWindow } from 'electron';
import type { TrackingSnapshot } from '../../contracts/tracking';
import type { ScreenshotWarning } from '../../contracts/screenshots';
import type { IdlePrompt } from '../../contracts/idle';

type TrackingStateListener = (snapshot: TrackingSnapshot | null) => void;

let trayListener: TrackingStateListener | null = null;

export function setTrayTrackingStateListener(listener: TrackingStateListener | null): void {
    trayListener = listener;
}

export function emitTrackingStateChanged(
    win: BrowserWindow | null,
    snapshot: TrackingSnapshot | null
): void {
    if (win && !win.isDestroyed()) {
        win.webContents.send('tracking:on-state-changed', snapshot);
    }

    trayListener?.(snapshot);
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
