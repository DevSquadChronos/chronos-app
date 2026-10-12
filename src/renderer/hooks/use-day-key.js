import { useEffect, useState } from 'react';
import { localDayKey } from '@/helpers/relative-day';

const AFTER_MIDNIGHT_MS = 5_000;

function msUntilNextDay(now) {
    const nextMidnight = new Date(now);
    nextMidnight.setHours(24, 0, 0, 0);

    return nextMidnight.getTime() - now.getTime() + AFTER_MIDNIGHT_MS;
}

export default function useDayKey() {
    const [dayKey, setDayKey] = useState(() => localDayKey(new Date()));

    useEffect(() => {
        let timer;

        function refresh() {
            setDayKey(localDayKey(new Date()));
        }

        function schedule() {
            timer = setTimeout(() => {
                refresh();
                schedule();
            }, msUntilNextDay(new Date()));
        }

        schedule();
        window.addEventListener('focus', refresh);

        return () => {
            clearTimeout(timer);
            window.removeEventListener('focus', refresh);
        };
    }, []);

    return dayKey;
}
