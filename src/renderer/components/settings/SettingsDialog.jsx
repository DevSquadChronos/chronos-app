import { useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle
} from '@/renderer/components/ui/dialog';
import AboutCard from './AboutCard';
import RemindersCard from './RemindersCard';
import UpdatesCard from './UpdatesCard';

export default function SettingsDialog({ trigger }) {
    const [open, setOpen] = useState(false);

    return (
        <>
            <span onClick={() => setOpen(true)}>{trigger}</span>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Settings</DialogTitle>
                        <DialogDescription>
                            App information, updates and reminders.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-6">
                        <AboutCard />
                        <UpdatesCard />
                        <RemindersCard />
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
