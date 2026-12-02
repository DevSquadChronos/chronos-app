import { Check, ChevronDown, Globe } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { systemTimeZone } from '@/helpers/timezone';
import {
    Command,
    CommandEmpty,
    CommandInput,
    CommandItem,
    CommandList
} from '@/renderer/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/renderer/components/ui/popover';
import { LOAD_STATUS } from '@/renderer/lib/status';
import { buildTimezoneEntries, supportedTimeZones } from '@/renderer/lib/timezone-entries';

function searchValue(entry, yoursLabel) {
    return [entry.label, entry.searchText, entry.isYours && yoursLabel].filter(Boolean).join(' ');
}

function EntryLabel({ entry, withSuffix = true }) {
    const { t } = useTranslation();
    const suffix = withSuffix && entry.isYours ? t('(yours)') : null;

    return (
        <span className="min-w-0 flex-1 truncate">
            {entry.label}
            {suffix && ' '}
            {suffix && <span className="text-muted-foreground">{suffix}</span>}
        </span>
    );
}

export default function TimezoneCombobox({ setting, disabled = false }) {
    const { t } = useTranslation();
    const { state, status, saving, select } = setting;
    const [open, setOpen] = useState(false);
    const listId = useId();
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
    const pinned = entries.find((entry) => entry.isSystemDefault);
    const listed = entries.filter((entry) => !entry.isSystemDefault);
    const selected = entries.find((entry) => entry.selected);
    const loading = status === LOAD_STATUS.LOADING && !state;

    function pick(entry) {
        setOpen(false);
        select(entry.value);
    }

    return (
        <Popover modal open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    role="combobox"
                    aria-label={t('Timezone')}
                    aria-expanded={open}
                    aria-controls={listId}
                    disabled={disabled || saving || !state}
                    className="flex h-11 w-full items-center justify-between gap-2 rounded-full border border-input bg-card px-4 py-2 text-left text-sm whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white/5"
                >
                    <Globe aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    {loading ? (
                        <span className="flex-1 truncate">{t('Loading…')}</span>
                    ) : selected ? (
                        <EntryLabel entry={selected} withSuffix={false} />
                    ) : (
                        <span className="flex-1 truncate text-muted-foreground">
                            {t('Select a timezone')}
                        </span>
                    )}
                    <ChevronDown aria-hidden="true" className="size-4 shrink-0 opacity-50" />
                </button>
            </PopoverTrigger>
            <PopoverContent
                id={listId}
                align="start"
                className="w-(--radix-popover-trigger-width) p-0"
                onOpenAutoFocus={(event) => {
                    event.preventDefault();
                    event.currentTarget.querySelector('input')?.focus();
                }}
            >
                <Command loop>
                    <CommandInput placeholder={t('Search by city or time zone')} />
                    <CommandList>
                        <CommandEmpty>{t('No timezone found.')}</CommandEmpty>
                        {listed.map((entry) => (
                            <CommandItem
                                key={entry.id}
                                value={searchValue(entry, t('yours'))}
                                aria-checked={entry.selected}
                                onSelect={() => pick(entry)}
                            >
                                <EntryLabel entry={entry} />
                                {entry.selected && <Check aria-hidden="true" className="size-4" />}
                            </CommandItem>
                        ))}
                    </CommandList>
                    {pinned && (
                        <div
                            role="listbox"
                            aria-label={t('System timezone')}
                            className="border-t p-1"
                        >
                            <button
                                type="button"
                                role="option"
                                aria-selected={pinned.selected}
                                aria-checked={pinned.selected}
                                onClick={() => pick(pinned)}
                                className="flex w-full cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-hidden select-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground"
                            >
                                <EntryLabel entry={pinned} />
                                {pinned.selected && <Check aria-hidden="true" className="size-4" />}
                            </button>
                        </div>
                    )}
                </Command>
            </PopoverContent>
        </Popover>
    );
}
