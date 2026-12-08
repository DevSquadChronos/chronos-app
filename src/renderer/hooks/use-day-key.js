import { useEffect, useState } from 'react';
import { localDayKey } from '@/helpers/relative-day';
import { msUntilNextZonedDay } from '@/helpers/timezone';
import { useTimezone } from '@/renderer/contexts/TimezoneProvider';
import { onTrustedClockSynced, TrustedDate } from '@/renderer/lib/trusted-clock';

const AFTER_MIDNIGHT_MS = 5_000;

export default function useDayKey() {
    const timeZone = useTimezone()?.timeZone;
    const [dayKey, setDayKey] = useState(() => localDayKey(new TrustedDate()));

    useEffect(() => {
        let timer;

        function refresh() {
            setDayKey(localDayKey(new TrustedDate()));
        }

        function schedule() {
            clearTimeout(timer);
            timer = setTimeout(
                () => {
                    refresh();
                    schedule();
                },
                msUntilNextZonedDay(new TrustedDate().now()) + AFTER_MIDNIGHT_MS
            );
        }

        function onSynced() {
            refresh();
            schedule();
        }

        refresh();
        schedule();
        window.addEventListener('focus', refresh);
        const unsubscribe = onTrustedClockSynced(onSynced);

        return () => {
            clearTimeout(timer);
            window.removeEventListener('focus', refresh);
            unsubscribe();
        };
    }, [timeZone]);

    return dayKey;
}
