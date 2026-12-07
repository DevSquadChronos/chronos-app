import type { BrowserWindow } from 'electron';
import type { TrackReminderSettings } from '@/contracts/track-reminder';
import { send } from './send';

export function emitTrackReminderSettingsChanged(
    win: BrowserWindow | null,
    settings: TrackReminderSettings
): void {
    send(win, 'track-reminder:on-settings-changed', settings);
}
