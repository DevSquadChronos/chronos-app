import { dialog } from 'electron';
import { TRACKING_STATUS } from '@/contracts/tracking';
import type { TrackingSnapshot } from '@/contracts/tracking';

interface ConfirmCopy {
    message: string;
    detail: string;
    confirmLabel: string;
}

function copyFor(snapshot: TrackingSnapshot | null): ConfirmCopy {
    if (snapshot?.status === TRACKING_STATUS.RUNNING) {
        return {
            message: 'Pause tracking and sign out?',
            detail: 'The timer is running. Signing out pauses it first so the time tracked so far is saved.',
            confirmLabel: 'Pause tracking and sign out'
        };
    }

    return {
        message: 'Sign out?',
        detail: snapshot
            ? 'Your paused time entry is already saved. It will be waiting when you sign in again.'
            : "You'll need to sign in again to continue tracking time.",
        confirmLabel: 'Sign out'
    };
}

export async function confirmSignOut(snapshot: TrackingSnapshot | null): Promise<boolean> {
    const { message, detail, confirmLabel } = copyFor(snapshot);

    const { response } = await dialog.showMessageBox({
        type: 'question',
        buttons: ['Cancel', confirmLabel],
        defaultId: 0,
        cancelId: 0,
        message,
        detail
    });

    return response === 1;
}

export async function alertOfflineSignOutBlocked(): Promise<void> {
    await dialog.showMessageBox({
        type: 'warning',
        buttons: ['OK'],
        defaultId: 0,
        message: "You're offline",
        detail: 'Reconnect to the internet before signing out so your tracked time can finish syncing.'
    });
}

export async function alertSignOutBlocked(pendingCount: number): Promise<void> {
    await dialog.showMessageBox({
        type: 'warning',
        buttons: ['OK'],
        defaultId: 0,
        message: "Can't sign out yet",
        detail: `${pendingCount} unsynced item${pendingCount === 1 ? '' : 's'} couldn't be sent to the server. Check your connection and try again — signing out now would risk losing them.`
    });
}
