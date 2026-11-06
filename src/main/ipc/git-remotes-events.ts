import type { BrowserWindow } from 'electron';
import type { GitRemotesStatus } from '@/contracts/git-remotes';
import { send } from './send';

export function emitGitRemotesStatusChanged(
    win: BrowserWindow | null,
    status: GitRemotesStatus
): void {
    send(win, 'git-remotes:on-status-changed', status);
}
