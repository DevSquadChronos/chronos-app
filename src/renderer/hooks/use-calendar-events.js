import { useCallback, useEffect, useState } from 'react';

const REFRESH_MS = 15 * 60_000;

export const CALENDAR_STATUS = {
    LOADING: 'loading',
    READY: 'ready',
    NOT_CONNECTED: 'not_connected',
    ERROR: 'error'
};

const INITIAL = { status: CALENDAR_STATUS.LOADING, events: [] };

export default function useCalendarEvents(dayKey) {
    const [state, setState] = useState(INITIAL);
    const [reloadToken, setReloadToken] = useState(0);

    const reload = useCallback(() => setReloadToken((token) => token + 1), []);

    useEffect(() => {
        let cancelled = false;

        Promise.resolve(window.api?.calendar?.listEvents?.())
            .catch(() => null)
            .then((result) => {
                if (cancelled) {
                    return;
                }

                if (result?.ok) {
                    setState(
                        result.connected
                            ? { status: CALENDAR_STATUS.READY, events: result.events }
                            : { status: CALENDAR_STATUS.NOT_CONNECTED, events: [] }
                    );

                    return;
                }

                setState((current) =>
                    current.status === CALENDAR_STATUS.READY
                        ? current
                        : { status: CALENDAR_STATUS.ERROR, events: [] }
                );
            });

        return () => {
            cancelled = true;
        };
    }, [dayKey, reloadToken]);

    useEffect(() => {
        const timer = setInterval(reload, REFRESH_MS);

        window.addEventListener('focus', reload);

        return () => {
            clearInterval(timer);
            window.removeEventListener('focus', reload);
        };
    }, [reload]);

    return { ...state, reload };
}
