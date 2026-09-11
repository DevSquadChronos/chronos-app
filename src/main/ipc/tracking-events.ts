import type { BrowserWindow } from 'electron';
import type { TrackingSnapshot } from '../../contracts/tracking';

export function emitTrackingStateChanged(
    win: BrowserWindow | null,
    snapshot: TrackingSnapshot | null
): void {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('tracking:on-state-changed', snapshot);
}
