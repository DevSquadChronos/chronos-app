import type { BrowserWindow, IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import {
    TRACK_REMINDER_ERROR_CODE,
    type TrackReminderSettingsResult
} from '@/contracts/track-reminder';
import {
    isTrackReminderEnabled,
    onTrackReminderEnabledChange,
    setTrackReminderEnabled
} from '@/main/services/track-reminder/settings';
import { emitTrackReminderSettingsChanged } from './track-reminder-events';

const setEnabledPayloadSchema = z.object({ enabled: z.boolean() }).strict();

function isMainWindow(event: IpcMainInvokeEvent, getWindow: () => BrowserWindow | null): boolean {
    const win = getWindow();

    return win !== null && !win.isDestroyed() && event.sender === win.webContents;
}

function currentSettings(): TrackReminderSettingsResult {
    try {
        return { ok: true, settings: { enabled: isTrackReminderEnabled() } };
    } catch (error) {
        console.error('[track-reminder]', 'read failed', error);
        return { ok: false, error: { code: TRACK_REMINDER_ERROR_CODE.UNKNOWN_ERROR } };
    }
}

export function registerTrackReminderHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle(
        'track-reminder:get-settings',
        (event: IpcMainInvokeEvent): TrackReminderSettingsResult => {
            if (!isMainWindow(event, getWindow)) {
                return { ok: false, error: { code: TRACK_REMINDER_ERROR_CODE.FORBIDDEN } };
            }

            return currentSettings();
        }
    );

    ipc.handle(
        'track-reminder:set-enabled',
        (event: IpcMainInvokeEvent, payload: unknown): TrackReminderSettingsResult => {
            if (!isMainWindow(event, getWindow)) {
                return { ok: false, error: { code: TRACK_REMINDER_ERROR_CODE.FORBIDDEN } };
            }

            const parsed = setEnabledPayloadSchema.safeParse(payload);

            if (!parsed.success) {
                return { ok: false, error: { code: TRACK_REMINDER_ERROR_CODE.VALIDATION_FAILED } };
            }

            try {
                setTrackReminderEnabled(parsed.data.enabled);
            } catch (error) {
                console.error('[track-reminder:set-enabled]', 'failed', error);
                return { ok: false, error: { code: TRACK_REMINDER_ERROR_CODE.UNKNOWN_ERROR } };
            }

            return currentSettings();
        }
    );

    onTrackReminderEnabledChange((enabled) =>
        emitTrackReminderSettingsChanged(getWindow(), { enabled })
    );
}
