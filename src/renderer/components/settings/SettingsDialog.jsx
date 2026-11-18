import { useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle
} from '@/renderer/components/ui/dialog';
import AboutCard from './AboutCard';
import UpdatesCard from './UpdatesCard';

export default function SettingsDialog({ trigger }) {
    const [open, setOpen] = useState(false);

    return (
        <>
            <span role="presentation" onClick={() => setOpen(true)}>
                {trigger}
            </span>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Settings</DialogTitle>
                        <DialogDescription>App information and updates.</DialogDescription>
                    </DialogHeader>

                    <div className="space-y-6">
                        <AboutCard />
                        <UpdatesCard />
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
