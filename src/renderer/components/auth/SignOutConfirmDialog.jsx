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

    async function beginSignOut() {
        if (pending) return;

        const activeEntry = await window.api?.tracking?.getActiveEntry?.();

        if (!activeEntry) {
            setPending(true);
            try {
                await window.api?.auth.signOut();
                onSignedOut?.();
            } finally {
                setPending(false);
            }
            return;
        }

        setOpen(true);
    }

    async function confirmSignOut() {
        if (pending) return;
        setPending(true);

        try {
            await window.api?.tracking?.stopActiveEntry?.();
            await window.api?.auth.signOut({ force: true });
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
                <Button variant="outline" disabled={pending} onClick={beginSignOut}>
                    Sign out
                </Button>
            )}

            <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Stop tracking and sign out?</DialogTitle>
                        <DialogDescription>
                            You have an active time entry. Signing out will stop it first. This
                            can&apos;t be undone.
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter>
                        <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                        <Button variant="destructive" disabled={pending} onClick={confirmSignOut}>
                            {pending ? 'Signing out…' : 'Stop tracking and sign out'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
