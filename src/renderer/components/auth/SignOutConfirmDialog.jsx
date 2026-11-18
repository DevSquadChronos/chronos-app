import { useState } from 'react';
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
                    Sign out
                </Button>
            )}

            <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>
                            {isOffline
                                ? "You're offline"
                                : isBlocked
                                  ? "Can't sign out yet"
                                  : isRunning
                                    ? 'Pause tracking and sign out?'
                                    : 'Sign out?'}
                        </DialogTitle>
                        <DialogDescription>
                            {isOffline
                                ? 'Reconnect to the internet before signing out so your tracked time can finish syncing.'
                                : isBlocked
                                  ? `${blockReason.pendingCount} unsynced item${blockReason.pendingCount === 1 ? '' : 's'} couldn't be sent to the server. Check your connection and try again — signing out now would risk losing them.`
                                  : isRunning
                                    ? 'The timer is running. Signing out pauses it first so the time tracked so far is saved.'
                                    : hasActiveEntry
                                      ? 'Your paused time entry is already saved. It will be waiting when you sign in again.'
                                      : "You'll need to sign in again to continue tracking time."}
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter>
                        <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                        <Button variant="danger" disabled={pending} onClick={confirmSignOut}>
                            {pending
                                ? 'Signing out…'
                                : isBlocked
                                  ? 'Try again'
                                  : isRunning
                                    ? 'Pause tracking and sign out'
                                    : 'Sign out'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
