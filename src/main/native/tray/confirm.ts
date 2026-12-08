import { dialog } from 'electron';
import { TRACKING_STATUS } from '@/contracts/tracking';
import type { TrackingSnapshot } from '@/contracts/tracking';
import { t } from '@/main/i18n';

interface ConfirmCopy {
    message: string;
    detail: string;
    confirmLabel: string;
}

function copyFor(snapshot: TrackingSnapshot | null): ConfirmCopy {
    if (snapshot?.status === TRACKING_STATUS.RUNNING) {
        return {
            message: t('Pause tracking and sign out?'),
            detail: t(
                'The timer is running. Signing out pauses it first so the time tracked so far is saved.'
            ),
            confirmLabel: t('Pause tracking and sign out')
        };
    }

    return {
        message: t('Sign out?'),
        detail: snapshot
            ? t(
                  'Your paused time entry is already saved. It will be waiting when you sign in again.'
              )
            : t("You'll need to sign in again to continue tracking time."),
        confirmLabel: t('Sign out')
    };
}

export async function confirmSignOut(snapshot: TrackingSnapshot | null): Promise<boolean> {
    const { message, detail, confirmLabel } = copyFor(snapshot);

    const { response } = await dialog.showMessageBox({
        type: 'question',
        buttons: [t('Cancel'), confirmLabel],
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
        buttons: [t('OK')],
        defaultId: 0,
        message: t("You're offline"),
        detail: t(
            'Reconnect to the internet before signing out so your tracked time can finish syncing.'
        )
    });
}

export async function alertSignOutBlocked(pendingCount: number): Promise<void> {
    await dialog.showMessageBox({
        type: 'warning',
        buttons: [t('OK')],
        defaultId: 0,
        message: t("Can't sign out yet"),
        detail: t(
            "{{count}} unsynced items couldn't be sent to the server. Check your connection and try again — signing out now would risk losing them.",
            { count: pendingCount }
        )
    });
}
