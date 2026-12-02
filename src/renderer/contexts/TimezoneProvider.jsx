import { createContext, useContext, useEffect, useState } from 'react';
import { activeTimeZone, setActiveTimeZone } from '@/helpers/timezone';

export function useTimezoneState() {
    const [timeZone, setTimeZone] = useState(activeTimeZone);

    useEffect(() => {
        let received = false;
        let cancelled = false;

        function apply(value) {
            setActiveTimeZone(value);
            setTimeZone(activeTimeZone());
        }

        Promise.resolve(window.api?.timezone?.getEffective?.()).then((value) => {
            if (!cancelled && !received && value) {
                apply(value);
            }
        });

        const unsubscribe = window.api?.timezone?.onChanged?.((value) => {
            received = true;
            apply(value);
        });

        return () => {
            cancelled = true;
            unsubscribe?.();
        };
    }, []);

    return { timeZone };
}

export const TimezoneContext = createContext(null);

export const TimezoneProvider = TimezoneContext.Provider;

export const useTimezone = () => useContext(TimezoneContext);
