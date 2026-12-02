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
                    {t('Sign out')}
                </Button>
            )}

            <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>
                            {isOffline
                                ? t("You're offline")
                                : isBlocked
                                  ? t("Can't sign out yet")
                                  : isRunning
                                    ? t('Pause tracking and sign out?')
                                    : t('Sign out?')}
                        </DialogTitle>
                        <DialogDescription>
                            {isOffline
                                ? t(
                                      'Reconnect to the internet before signing out so your tracked time can finish syncing.'
                                  )
                                : isBlocked
                                  ? t(
                                        "{{count}} unsynced items couldn't be sent to the server. Check your connection and try again — signing out now would risk losing them.",
                                        {
                                            count: blockReason.pendingCount
                                        }
                                    )
                                  : isRunning
                                    ? t(
                                          'The timer is running. Signing out pauses it first so the time tracked so far is saved.'
                                      )
                                    : hasActiveEntry
                                      ? t(
                                            'Your paused time entry is already saved. It will be waiting when you sign in again.'
                                        )
                                      : t(
                                            "You'll need to sign in again to continue tracking time."
                                        )}
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter>
                        <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
                            {t('Cancel')}
                        </Button>
                        <Button variant="danger" disabled={pending} onClick={confirmSignOut}>
                            {pending
                                ? t('Signing out…')
                                : isBlocked
                                  ? t('Try again')
                                  : isRunning
                                    ? t('Pause tracking and sign out')
                                    : t('Sign out')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
