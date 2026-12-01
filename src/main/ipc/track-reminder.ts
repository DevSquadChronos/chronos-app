import type { BrowserWindow, IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { TRACK_REMINDER_ERROR_CODE } from '@/contracts/track-reminder';
import type { TrackReminderSettingsResult } from '@/contracts/track-reminder';
import {
    MAX_FIRST_REMINDER_MINUTES,
    MIN_FIRST_REMINDER_MINUTES
} from '@/main/constants/track-reminder';
import { saveTrackReminderPreference } from '@/main/services/track-reminder/preferences';
import {
    getTrackReminderSettings,
    onTrackReminderSettingsChange
} from '@/main/services/track-reminder/settings';
import { emitTrackReminderSettingsChanged } from './track-reminder-events';

const setEnabledPayloadSchema = z.object({ enabled: z.boolean() }).strict();
const setMinutesPayloadSchema = z
    .object({
        minutes: z.number().int().min(MIN_FIRST_REMINDER_MINUTES).max(MAX_FIRST_REMINDER_MINUTES)
    })
    .strict();

function isMainWindow(event: IpcMainInvokeEvent, getWindow: () => BrowserWindow | null): boolean {
    const win = getWindow();

    return win !== null && !win.isDestroyed() && event.sender === win.webContents;
}

function currentSettings(): TrackReminderSettingsResult {
    try {
        return { ok: true, settings: getTrackReminderSettings() };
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
        async (
            event: IpcMainInvokeEvent,
            payload: unknown
        ): Promise<TrackReminderSettingsResult> => {
            if (!isMainWindow(event, getWindow)) {
                return { ok: false, error: { code: TRACK_REMINDER_ERROR_CODE.FORBIDDEN } };
            }

            const parsed = setEnabledPayloadSchema.safeParse(payload);

            if (!parsed.success) {
                return { ok: false, error: { code: TRACK_REMINDER_ERROR_CODE.VALIDATION_FAILED } };
            }

            try {
                const outcome = await saveTrackReminderPreference({ enabled: parsed.data.enabled });

                if (outcome === 'rejected') {
                    return {
                        ok: false,
                        error: { code: TRACK_REMINDER_ERROR_CODE.VALIDATION_FAILED }
                    };
                }
            } catch (error) {
                console.error('[track-reminder:set-enabled]', 'failed', error);

                return { ok: false, error: { code: TRACK_REMINDER_ERROR_CODE.UNKNOWN_ERROR } };
            }

            return currentSettings();
        }
    );

    ipc.handle(
        'track-reminder:set-first-reminder-minutes',
        async (
            event: IpcMainInvokeEvent,
            payload: unknown
        ): Promise<TrackReminderSettingsResult> => {
            if (!isMainWindow(event, getWindow)) {
                return { ok: false, error: { code: TRACK_REMINDER_ERROR_CODE.FORBIDDEN } };
            }

            const parsed = setMinutesPayloadSchema.safeParse(payload);

            if (!parsed.success) {
                return { ok: false, error: { code: TRACK_REMINDER_ERROR_CODE.VALIDATION_FAILED } };
            }

            try {
                const outcome = await saveTrackReminderPreference({
                    firstReminderMinutes: parsed.data.minutes
                });

                if (outcome === 'rejected') {
                    return {
                        ok: false,
                        error: { code: TRACK_REMINDER_ERROR_CODE.VALIDATION_FAILED }
                    };
                }
            } catch (error) {
                console.error('[track-reminder:set-first-reminder-minutes]', 'failed', error);

                return { ok: false, error: { code: TRACK_REMINDER_ERROR_CODE.UNKNOWN_ERROR } };
            }

            return currentSettings();
        }
    );

    onTrackReminderSettingsChange((settings) =>
        emitTrackReminderSettingsChanged(getWindow(), settings)
    );
}
