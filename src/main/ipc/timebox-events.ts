import type { BrowserWindow } from 'electron';
import type { TimeboxAlert } from '@/contracts/timebox';
import { send } from './send';

export function emitTimeboxAlert(win: BrowserWindow | null, alert: TimeboxAlert): void {
    send(win, 'timebox:on-alert', alert);
}
