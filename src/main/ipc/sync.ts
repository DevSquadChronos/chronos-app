import type { IpcMain } from 'electron';
import { IPC_CHANNELS } from '@/contracts/channels';
import type { SyncStatus } from '@/contracts/sync';
import { getSyncStatus } from '@/main/services/sync/status';

export function registerSyncHandlers(ipc: IpcMain): void {
    ipc.handle(IPC_CHANNELS.sync.getStatus, async (): Promise<SyncStatus> => getSyncStatus());
}
