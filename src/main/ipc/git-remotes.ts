import { shell } from 'electron';
import type { BrowserWindow, IpcMain, IpcMainInvokeEvent } from 'electron';
import type { GitRemotesStatus } from '@/contracts/git-remotes';
import {
    getUnmonitoredFolders,
    onUnmonitoredFoldersChanged
} from '@/main/services/git-remotes/protected-folders';
import { emitGitRemotesStatusChanged } from './git-remotes-events';

const PRIVACY_FILES_AND_FOLDERS_URL =
    'x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders';

function isMainWindow(event: IpcMainInvokeEvent, getWindow: () => BrowserWindow | null): boolean {
    const win = getWindow();

    return win !== null && !win.isDestroyed() && event.sender === win.webContents;
}

export function registerGitRemotesHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle('git-remotes:get-status', (event): GitRemotesStatus => ({
        unmonitoredFolders: isMainWindow(event, getWindow) ? getUnmonitoredFolders() : []
    }));

    ipc.handle('git-remotes:open-privacy-settings', async (event): Promise<void> => {
        if (!isMainWindow(event, getWindow)) {
            throw new Error('Not allowed');
        }

        if (process.platform !== 'darwin') {
            return;
        }

        try {
            await shell.openExternal(PRIVACY_FILES_AND_FOLDERS_URL);
        } catch (error) {
            console.error('[git-remotes] could not open System Settings', error);

            throw new Error('Could not open System Settings');
        }
    });

    onUnmonitoredFoldersChanged((unmonitoredFolders) =>
        emitGitRemotesStatusChanged(getWindow(), { unmonitoredFolders })
    );
}
