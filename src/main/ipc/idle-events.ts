import type { BrowserWindow } from 'electron';
import type { IdlePrompt } from '@/contracts/idle';
import { IPC_CHANNELS } from '@/contracts/channels';
import { send } from './send';

export function emitIdlePrompt(win: BrowserWindow | null, prompt: IdlePrompt | null): void {
    send(win, IPC_CHANNELS.idle.onPromptChanged, prompt);
}
