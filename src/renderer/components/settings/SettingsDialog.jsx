import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle
} from '@/renderer/components/ui/dialog';
import AboutCard from './AboutCard';
import LanguageCard from './LanguageCard';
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
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t('Settings')}</DialogTitle>
                        <DialogDescription>{t('App information and updates.')}</DialogDescription>
                    </DialogHeader>

                    <div className="space-y-6">
                        <AboutCard />
                        <LanguageCard />
                        <UpdatesCard />
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
