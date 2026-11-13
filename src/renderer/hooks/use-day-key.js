import { useEffect, useState } from 'react';
import { localDayKey } from '@/helpers/relative-day';
import { onTrustedClockSynced, TrustedDate } from '@/renderer/lib/trusted-clock';

const AFTER_MIDNIGHT_MS = 5_000;

function msUntilNextDay(now) {
    const nextMidnight = new Date(now);
    nextMidnight.setHours(24, 0, 0, 0);

    return nextMidnight.getTime() - now.getTime() + AFTER_MIDNIGHT_MS;
}

export default function useDayKey() {
    const [dayKey, setDayKey] = useState(() => localDayKey(new TrustedDate()));

    useEffect(() => {
        let timer;

        function refresh() {
            setDayKey(localDayKey(new TrustedDate()));
        }

        function schedule() {
            clearTimeout(timer);
            timer = setTimeout(() => {
                refresh();
                schedule();
            }, msUntilNextDay(new TrustedDate()));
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
    }, []);

    return dayKey;
}
