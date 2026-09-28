import type { BrowserWindow } from 'electron';
import { IPC_CHANNELS } from '@/contracts/channels';
import type { SyncStatus } from '@/contracts/sync';
import { send } from './send';

export function emitSyncStatusChanged(win: BrowserWindow | null, status: SyncStatus): void {
    send(win, IPC_CHANNELS.sync.onStateChanged, status);
}
