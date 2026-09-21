import type { BrowserWindow } from 'electron';
import type { IdlePrompt } from '../../contracts/idle';
import { send } from './send';

export function emitIdlePrompt(win: BrowserWindow | null, prompt: IdlePrompt | null): void {
    send(win, 'idle:on-prompt-changed', prompt);
}
