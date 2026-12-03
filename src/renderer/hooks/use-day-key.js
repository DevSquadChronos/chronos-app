import { useEffect, useState } from 'react';
import { localDayKey } from '@/helpers/relative-day';
import { msUntilNextZonedDay } from '@/helpers/timezone';
import { useTimezone } from '@/renderer/contexts/TimezoneProvider';

const AFTER_MIDNIGHT_MS = 5_000;

export default function useDayKey() {
    const timeZone = useTimezone()?.timeZone;
    const [dayKey, setDayKey] = useState(() => localDayKey(new Date()));

    useEffect(() => {
        let timer;

        function refresh() {
            setDayKey(localDayKey(new Date()));
        }

        function schedule() {
            timer = setTimeout(
                () => {
                    refresh();
                    schedule();
                },
                msUntilNextZonedDay(Date.now()) + AFTER_MIDNIGHT_MS
            );
        }

        refresh();
        schedule();
        window.addEventListener('focus', refresh);

        return () => {
            clearTimeout(timer);
            window.removeEventListener('focus', refresh);
        };
    }, [timeZone]);

    return dayKey;
}
