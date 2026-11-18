import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SIGN_OUT_ERROR_CODE } from '@/contracts/auth';
import { TRACKING_STATUS } from '@/contracts/tracking';
import { Button } from '@/renderer/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '@/renderer/components/ui/dialog';

export default function SignOutConfirmDialog({ onSignedOut, trigger }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const [pending, setPending] = useState(false);
    const [hasActiveEntry, setHasActiveEntry] = useState(false);
    const [isRunning, setIsRunning] = useState(false);
    const [blockReason, setBlockReason] = useState(null);

    async function beginSignOut() {
        if (pending) {
            return;
        }

        const result = await window.api?.tracking.getState();
        const tracking = result?.ok ? result.tracking : null;

        setHasActiveEntry(Boolean(tracking));
        setIsRunning(tracking?.status === TRACKING_STATUS.RUNNING);
        setBlockReason(null);
        setOpen(true);
    }

    async function confirmSignOut() {
        if (pending) {
            return;
        }

        setPending(true);

        try {
            if (isRunning) {
                await window.api?.tracking.pause();
            }

            const result = await window.api?.auth.signOut({ force: hasActiveEntry });

            if (result && !result.ok) {
                setBlockReason(result.error);

                return;
            }

            setOpen(false);
            onSignedOut?.();
        } finally {
            setPending(false);
        }
    }

    const isOffline = blockReason?.code === SIGN_OUT_ERROR_CODE.OFFLINE;
    const isBlocked = blockReason !== null;

    return (
        <>
            {trigger ? (
                <span role="presentation" onClick={beginSignOut}>
                    {trigger}
                </span>
            ) : (
                <Button variant="danger" disabled={pending} onClick={beginSignOut}>
                    {t('auth.signOut.trigger')}
                </Button>
            )}

            <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>
                            {isOffline
                                ? t('auth.signOut.titleOffline')
                                : isBlocked
                                  ? t('auth.signOut.titleBlocked')
                                  : isRunning
                                    ? t('auth.signOut.titlePause')
                                    : t('auth.signOut.title')}
                        </DialogTitle>
                        <DialogDescription>
                            {isOffline
                                ? t('auth.signOut.bodyOffline')
                                : isBlocked
                                  ? t('auth.signOut.blockedBody', {
                                        count: blockReason.pendingCount
                                    })
                                  : isRunning
                                    ? t('auth.signOut.bodyPause')
                                    : hasActiveEntry
                                      ? t('auth.signOut.bodySaved')
                                      : t('auth.signOut.bodyDefault')}
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter>
                        <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
                            {t('auth.signOut.cancel')}
                        </Button>
                        <Button variant="danger" disabled={pending} onClick={confirmSignOut}>
                            {pending
                                ? t('auth.signOut.pending')
                                : isBlocked
                                  ? t('auth.signOut.tryAgain')
                                  : isRunning
                                    ? t('auth.signOut.pauseAndSignOut')
                                    : t('auth.signOut.confirm')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
