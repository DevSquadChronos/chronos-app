import type { BrowserWindow } from 'electron';
import type { SyncStatus } from '../../contracts/sync';
import { send } from './send';

export function emitSyncStatusChanged(win: BrowserWindow | null, status: SyncStatus): void {
    send(win, 'sync:on-state-changed', status);
}
