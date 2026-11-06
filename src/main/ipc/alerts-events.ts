import type { BrowserWindow } from 'electron';
import type { OpenTaskInput } from '@/contracts/alerts';
import { send } from './send';

export function emitOpenTask(win: BrowserWindow | null, input: OpenTaskInput): void {
    send(win, 'alerts:open-task', input);
}
