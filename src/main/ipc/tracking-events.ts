import type { BrowserWindow } from 'electron';
import type { ScreenshotWarning } from '@/contracts/screenshots';
import type { TrackingSnapshot } from '@/contracts/tracking';
import { send } from './send';

type TrackingStateListener = (snapshot: TrackingSnapshot | null) => void;

let trayListener: TrackingStateListener | null = null;
const listeners = new Set<TrackingStateListener>();

export function setTrayTrackingStateListener(listener: TrackingStateListener | null): void {
    trayListener = listener;
}

export function addTrackingStateListener(listener: TrackingStateListener): () => void {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

export function emitTrackingStateChanged(
    win: BrowserWindow | null,
    snapshot: TrackingSnapshot | null
): void {
    send(win, 'tracking:on-state-changed', snapshot);
    trayListener?.(snapshot);

    for (const listener of listeners) {
        listener(snapshot);
    }
}

export function emitProjectArchived(win: BrowserWindow | null): void {
    send(win, 'tracking:on-project-archived', null);
}

export function emitScreenshotCaptureWarning(
    win: BrowserWindow | null,
    warning: ScreenshotWarning | null
): void {
    send(win, 'screenshot:on-capture-warning', warning);
}
