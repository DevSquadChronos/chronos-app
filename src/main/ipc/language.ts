import type { BrowserWindow, IpcMain, IpcMainInvokeEvent } from 'electron';
import { rebuildAppMenu } from '@/main/native/app-menu';
import { refreshTrayTitle } from '@/main/native/tray';
import { setLanguage } from '@/main/services/language';
import { syncLanguage } from '@/main/services/language-sync';

function isMainWindowSender(
    getWindow: () => BrowserWindow | null,
    event: IpcMainInvokeEvent
): boolean {
    const window = getWindow();

    return !!window && !window.isDestroyed() && event.sender === window.webContents;
}

export function registerLanguageHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle('language:set', async (event, payload: unknown): Promise<boolean> => {
        if (!isMainWindowSender(getWindow, event)) {
            return false;
        }

        const changed = setLanguage(payload);

        if (changed) {
            refreshTrayTitle();
            rebuildAppMenu();
            void syncLanguage();
        }

        return changed;
    });
}
