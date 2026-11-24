import { useState } from 'react';
import { Button } from '@/renderer/components/ui/button';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import useTimezoneSetting from '@/renderer/hooks/use-timezone-setting';
import { LOAD_STATUS } from '@/renderer/lib/status';
import TimezoneDialog from './TimezoneDialog';

export default function TimezoneCard() {
    const { activeOrganizationSlug, status: organizationsStatus } = useOrganizations();
    const [open, setOpen] = useState(false);
    const setting = useTimezoneSetting(activeOrganizationSlug, true);
    const noOrganization = organizationsStatus !== LOAD_STATUS.LOADING && !activeOrganizationSlug;

    return (
        <section className="space-y-5">
            <h3 className="text-xl leading-none font-medium text-foreground">Timezone</h3>
            <div className="flex items-center justify-between gap-4 text-sm">
                <div className="space-y-1">
                    <p className="font-semibold text-foreground">Timezone for your days</p>
                    <p className="text-muted-foreground">
                        {setting.state?.effective ?? '—'}
                        {setting.state?.custom === null && ' (organization default)'}
                    </p>
                </div>
                <Button variant="outline" disabled={noOrganization} onClick={() => setOpen(true)}>
                    Change
                </Button>
            </div>
            <TimezoneDialog
                open={open}
                onOpenChange={setOpen}
                setting={setting}
                noOrganization={noOrganization}
            />
        </section>
    );
}
