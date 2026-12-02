import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogTitle } from '@/renderer/components/ui/dialog';
import AboutCard from './AboutCard';
import LanguageCard from './LanguageCard';
import RemindersCard from './RemindersCard';
import TimezoneCard from './TimezoneCard';
import UpdatesCard from './UpdatesCard';

export default function SettingsDialog({ trigger }) {
    const { t } = useTranslation();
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
                    <DialogTitle className="sr-only">{t('Settings')}</DialogTitle>

                    <div className="-mr-3 space-y-10 overflow-y-auto pr-3">
                        <AboutCard />
                        <LanguageCard />
                        <UpdatesCard />
                        <RemindersCard />
                        <TimezoneCard />
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
