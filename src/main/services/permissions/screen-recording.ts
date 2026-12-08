import { shell, systemPreferences } from 'electron';
import { SCREEN_RECORDING_STATUS } from '@/contracts/permissions';
import type { ScreenRecordingStatus } from '@/contracts/permissions';

const SCREEN_RECORDING_SETTINGS_URL =
    'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture';

export function getScreenRecordingStatus(): ScreenRecordingStatus {
    if (process.platform !== 'darwin') {
        return SCREEN_RECORDING_STATUS.GRANTED;
    }

    if (process.env.SKIP_SCREEN_RECORDING_CHECK === 'true') {
        return SCREEN_RECORDING_STATUS.GRANTED;
    }

    try {
        return systemPreferences.getMediaAccessStatus('screen') === 'denied'
            ? SCREEN_RECORDING_STATUS.DENIED
            : SCREEN_RECORDING_STATUS.GRANTED;
    } catch {
        return SCREEN_RECORDING_STATUS.GRANTED;
    }
}

export async function openScreenRecordingSettings(): Promise<void> {
    if (process.platform !== 'darwin') {
        return;
    }

    await shell.openExternal(SCREEN_RECORDING_SETTINGS_URL);
}
