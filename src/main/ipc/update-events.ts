import type { BrowserWindow } from 'electron';
import type { UpdateStatus } from '@/contracts/update';
import { send } from './send';

export function emitUpdateStatusChanged(win: BrowserWindow | null, status: UpdateStatus): void {
    send(win, 'updates:on-status-changed', status);
}
