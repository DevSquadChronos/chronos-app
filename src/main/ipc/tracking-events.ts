import type { BrowserWindow } from 'electron';
import type { TrackingSnapshot } from '@/contracts/tracking';
import type { ScreenshotWarning } from '@/contracts/screenshots';
import { IPC_CHANNELS } from '@/contracts/channels';
import { send } from './send';

type TrackingStateListener = (snapshot: TrackingSnapshot | null) => void;

let trayListener: TrackingStateListener | null = null;

export function setTrayTrackingStateListener(listener: TrackingStateListener | null): void {
    trayListener = listener;
}

export function emitTrackingStateChanged(
    win: BrowserWindow | null,
    snapshot: TrackingSnapshot | null
): void {
    send(win, IPC_CHANNELS.tracking.onStateChanged, snapshot);
    trayListener?.(snapshot);
}

export function emitScreenshotCaptureWarning(
    win: BrowserWindow | null,
    warning: ScreenshotWarning | null
): void {
    send(win, IPC_CHANNELS.screenshot.onCaptureWarning, warning);
}
