import type { BrowserWindow } from 'electron';
import { AUTH_ERROR_CODE } from '@/contracts/auth';
import { IPC_CHANNELS } from '@/contracts/channels';
import { send } from './send';

export function emitSessionInvalidated(win: BrowserWindow | null): void {
    send(win, IPC_CHANNELS.auth.onSessionInvalidated, { reason: AUTH_ERROR_CODE.SESSION_EXPIRED });
}
