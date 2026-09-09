import { useState } from 'react';
import { TRACKING_STATUS } from '../../../contracts/tracking';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '@/components/ui/dialog';

export default function SignOutConfirmDialog({ onSignedOut, trigger }) {
    const [open, setOpen] = useState(false);
    const [pending, setPending] = useState(false);
    const [hasActiveEntry, setHasActiveEntry] = useState(false);
    const [isRunning, setIsRunning] = useState(false);

    async function beginSignOut() {
        if (pending) return;

        const result = await window.api?.tracking.getState();
        const tracking = result?.ok ? result.tracking : null;

        setHasActiveEntry(Boolean(tracking));
        setIsRunning(tracking?.status === TRACKING_STATUS.RUNNING);
        setOpen(true);
    }

    async function confirmSignOut() {
        if (pending) return;
        setPending(true);

        try {
            if (isRunning) {
                await window.api?.tracking.pause();
            }
            await window.api?.auth.signOut({ force: hasActiveEntry });
            setOpen(false);
            onSignedOut?.();
        } finally {
            setPending(false);
        }
    }

    return (
        <>
            {trigger ? (
                <span onClick={beginSignOut}>{trigger}</span>
            ) : (
                <Button variant="destructive-soft" disabled={pending} onClick={beginSignOut}>
                    Sign out
                </Button>
            )}

            <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>
                            {isRunning ? 'Pause tracking and sign out?' : 'Sign out?'}
                        </DialogTitle>
                        <DialogDescription>
                            {isRunning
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
                        <Button variant="destructive" disabled={pending} onClick={confirmSignOut}>
                            {pending
                                ? 'Signing out…'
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
