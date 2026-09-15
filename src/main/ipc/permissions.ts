import type { IpcMain } from 'electron';
import type { ScreenRecordingStatus } from '../../contracts/permissions';
import {
    getScreenRecordingStatus,
    openScreenRecordingSettings
} from '../services/permissions/screen-recording';

export function registerPermissionHandlers(ipc: IpcMain): void {
    ipc.handle('permissions:get-screen-recording-status', (): ScreenRecordingStatus =>
        getScreenRecordingStatus()
    );

    ipc.handle('permissions:open-screen-recording-settings', async (): Promise<void> => {
        await openScreenRecordingSettings();
    });
}
