import { useState } from 'react';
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

    async function beginSignOut() {
        if (pending) return;

        const activeEntry = await window.api?.tracking?.getActiveEntry?.();
        setHasActiveEntry(Boolean(activeEntry));
        setOpen(true);
    }

    async function confirmSignOut() {
        if (pending) return;
        setPending(true);

        try {
            if (hasActiveEntry) {
                await window.api?.tracking?.stopActiveEntry?.();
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
                            {hasActiveEntry ? 'Stop tracking and sign out?' : 'Sign out?'}
                        </DialogTitle>
                        <DialogDescription>
                            {hasActiveEntry
                                ? "You have an active time entry. Signing out will stop it first. This can't be undone."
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
                                : hasActiveEntry
                                  ? 'Stop tracking and sign out'
                                  : 'Sign out'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
