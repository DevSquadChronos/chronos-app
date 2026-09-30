import type { IpcMain } from 'electron';
import type { SyncStatus } from '@/contracts/sync';
import { getSyncStatus } from '@/main/services/sync/status';
import { checkConnectivity } from '@/main/services/sync/heartbeat';

export function registerSyncHandlers(ipc: IpcMain): void {
    ipc.handle('sync:get-status', async (): Promise<SyncStatus> => getSyncStatus());

    ipc.handle('sync:recheck', async (): Promise<void> => {
        await checkConnectivity();
    });
}
