import type { BrowserWindow } from 'electron';
import { send } from './send';

export function emitTimezoneChanged(win: BrowserWindow | null, timezone: string | null): void {
    send(win, 'timezone:on-changed', timezone);
}
