import type { IpcMain } from 'electron';
import { IPC_CHANNELS } from '@/contracts/channels';
import type { ScreenRecordingStatus } from '@/contracts/permissions';
import {
    getScreenRecordingStatus,
    openScreenRecordingSettings
} from '@/main/services/permissions/screen-recording';

export function registerPermissionHandlers(ipc: IpcMain): void {
    ipc.handle(IPC_CHANNELS.permissions.getScreenRecordingStatus, (): ScreenRecordingStatus =>
        getScreenRecordingStatus()
    );

    ipc.handle(IPC_CHANNELS.permissions.openScreenRecordingSettings, async (): Promise<void> => {
        await openScreenRecordingSettings();
    });
}
