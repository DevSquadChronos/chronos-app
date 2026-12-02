import { useState } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/renderer/components/ui/dialog';
import AboutCard from './AboutCard';
import RemindersCard from './RemindersCard';
import TimezoneCard from './TimezoneCard';
import UpdatesCard from './UpdatesCard';

export default function SettingsDialog({ trigger }) {
    const [open, setOpen] = useState(false);

    return (
        <>
            <span role="presentation" onClick={() => setOpen(true)}>
                {trigger}
            </span>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent
                    aria-describedby={undefined}
                    className="max-h-[calc(100vh-2rem)] grid-rows-[minmax(0,1fr)] p-8 sm:max-w-xl"
                >
                    <DialogTitle className="sr-only">Settings</DialogTitle>

                    <div className="-mr-3 space-y-10 overflow-y-auto pr-3">
                        <AboutCard />
                        <UpdatesCard />
                        <RemindersCard />
                        <TimezoneCard />
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
