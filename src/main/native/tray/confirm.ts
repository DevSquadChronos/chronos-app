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
            message: t('confirm.pauseSignOut.message'),
            detail: t('confirm.pauseSignOut.detail'),
            confirmLabel: t('confirm.pauseSignOut.confirm')
        };
    }

    return {
        message: t('confirm.signOut.message'),
        detail: snapshot ? t('confirm.signOut.detailPaused') : t('confirm.signOut.detailSignedIn'),
        confirmLabel: t('confirm.signOut.confirm')
    };
}

export async function confirmSignOut(snapshot: TrackingSnapshot | null): Promise<boolean> {
    const { message, detail, confirmLabel } = copyFor(snapshot);

    const { response } = await dialog.showMessageBox({
        type: 'question',
        buttons: [t('confirm.cancel'), confirmLabel],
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
        buttons: [t('confirm.ok')],
        defaultId: 0,
        message: t('confirm.offline.message'),
        detail: t('confirm.offline.detail')
    });
}

export async function alertSignOutBlocked(pendingCount: number): Promise<void> {
    await dialog.showMessageBox({
        type: 'warning',
        buttons: [t('confirm.ok')],
        defaultId: 0,
        message: t('confirm.blocked.message'),
        detail: t('confirm.blocked.detail', { count: pendingCount })
    });
}
