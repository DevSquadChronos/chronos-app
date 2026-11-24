import { Check } from 'lucide-react';
import { useMemo } from 'react';
import { systemTimeZone } from '@/helpers/timezone';
import {
    CommandDialog,
    CommandEmpty,
    CommandInput,
    CommandItem,
    CommandList
} from '@/renderer/components/ui/command';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import useTimezoneSetting from '@/renderer/hooks/use-timezone-setting';
import { LOAD_STATUS } from '@/renderer/lib/status';
import {
    buildTimezoneEntries,
    supportedTimeZones,
    timezoneErrorMessage
} from '@/renderer/lib/timezone-entries';

function searchValue(entry) {
    return entry.isYours ? `${entry.label} yours` : entry.label;
}

function Message({ children }) {
    return (
        <p role="alert" className="px-4 py-2 text-sm text-destructive">
            {children}
        </p>
    );
}

export default function TimezoneDialog({ open, onOpenChange }) {
    const { activeOrganizationSlug, status: organizationsStatus } = useOrganizations();
    const { state, status, saving, error, select } = useTimezoneSetting(
        activeOrganizationSlug,
        open
    );
    const noOrganization = organizationsStatus !== LOAD_STATUS.LOADING && !activeOrganizationSlug;
    const entries = useMemo(
        () =>
            state
                ? buildTimezoneEntries({
                      state,
                      systemZone: systemTimeZone(),
                      zones: supportedTimeZones()
                  })
                : [],
        [state]
    );

    return (
        <CommandDialog
            open={open}
            onOpenChange={onOpenChange}
            title="Timezone"
            description="Choose the timezone the app uses for your days. It applies to all your organizations and to the web app."
        >
            <CommandInput placeholder="Search timezones…" disabled={saving} />
            {(error || noOrganization) && (
                <Message>{error ?? timezoneErrorMessage('not_found')}</Message>
            )}
            {open && status === LOAD_STATUS.LOADING && !noOrganization && (
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">Loading…</p>
            )}
            <CommandList>
                <CommandEmpty>No timezone found.</CommandEmpty>
                {entries.map((entry) => (
                    <CommandItem
                        key={entry.id}
                        value={searchValue(entry)}
                        disabled={saving}
                        aria-checked={entry.selected}
                        onSelect={() => select(entry.value)}
                    >
                        <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                        {entry.isYours && (
                            <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                                Yours
                            </span>
                        )}
                        {entry.selected && <Check aria-hidden="true" className="size-4" />}
                    </CommandItem>
                ))}
            </CommandList>
        </CommandDialog>
    );
}
