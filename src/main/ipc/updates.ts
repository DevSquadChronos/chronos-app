import type { BrowserWindow, IpcMain, IpcMainInvokeEvent } from 'electron';
import type { UpdateStatus } from '@/contracts/update';
import { getUpdateStatus } from '@/main/services/updates/store';
import { checkForUpdates, quitAndInstall } from '@/main/services/updates/updater';

function isMainWindow(event: IpcMainInvokeEvent, getWindow: () => BrowserWindow | null): boolean {
    const win = getWindow();

    return win !== null && !win.isDestroyed() && event.sender === win.webContents;
}

export function registerUpdateHandlers(ipc: IpcMain, getWindow: () => BrowserWindow | null): void {
    ipc.handle('updates:get-status', (event): UpdateStatus => {
        if (!isMainWindow(event, getWindow)) {
            throw new Error('updates: unauthorized sender');
        }

        return getUpdateStatus();
    });

    ipc.handle('updates:check', async (event): Promise<UpdateStatus> => {
        if (!isMainWindow(event, getWindow)) {
            throw new Error('updates: unauthorized sender');
        }

        return checkForUpdates();
    });

    ipc.handle('updates:quit-and-install', (event): void => {
        if (!isMainWindow(event, getWindow)) {
            throw new Error('updates: unauthorized sender');
        }

        quitAndInstall();
    });
}
