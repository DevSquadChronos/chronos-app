import type { BrowserWindow } from 'electron';
import type { TimeDataChange } from '@/contracts/time-data';
import { send } from './send';

export function emitTimeDataChanged(win: BrowserWindow | null, change: TimeDataChange): void {
    send(win, 'time-data:on-changed', change);
}
