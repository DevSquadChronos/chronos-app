import type { BrowserWindow } from 'electron';
import type { TrackingSnapshot } from '../../contracts/tracking';
import type { ScreenshotWarning } from '../../contracts/screenshots';
import { send } from './send';

export function emitTrackingStateChanged(
    win: BrowserWindow | null,
    snapshot: TrackingSnapshot | null
): void {
    send(win, 'tracking:on-state-changed', snapshot);
}

export function emitScreenshotCaptureWarning(
    win: BrowserWindow | null,
    warning: ScreenshotWarning | null
): void {
    send(win, 'screenshot:on-capture-warning', warning);
}
