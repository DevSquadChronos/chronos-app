import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import useTimezoneSetting from '@/renderer/hooks/use-timezone-setting';
import { LOAD_STATUS } from '@/renderer/lib/status';
import { timezoneErrorMessage } from '@/renderer/lib/timezone-entries';
import TimezoneCombobox from './TimezoneCombobox';

export default function TimezoneCard() {
    const { activeOrganizationSlug, status: organizationsStatus } = useOrganizations();
    const setting = useTimezoneSetting(activeOrganizationSlug, true);
    const noOrganization = organizationsStatus !== LOAD_STATUS.LOADING && !activeOrganizationSlug;
    const message = noOrganization ? timezoneErrorMessage('not_found') : setting.error;

    return (
        <section className="space-y-5">
            <h3 className="text-xl leading-none font-medium text-foreground">Timezone</h3>
            <div className="space-y-2 text-sm">
                <p className="font-semibold text-foreground">Timezone for your days</p>
                <p className="text-muted-foreground">
                    The app uses it for your days. It applies to all your organizations and to the
                    web app.
                </p>
                <TimezoneCombobox setting={setting} disabled={noOrganization} />
                {message && (
                    <p role="alert" className="text-destructive">
                        {message}
                    </p>
                )}
            </div>
        </section>
    );
}
