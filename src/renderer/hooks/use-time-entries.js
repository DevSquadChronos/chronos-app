import { useCallback, useEffect, useRef, useState } from 'react';
import { LOAD_STATUS } from '@/renderer/lib/status';

export default function useTimeEntries(organizationSlug, reloadToken = 0) {
    const [entries, setEntries] = useState(null);
    const [status, setStatus] = useState(LOAD_STATUS.LOADING);
    const [stale, setStale] = useState(false);
    const [retryToken, setRetryToken] = useState(0);

    const entriesRef = useRef(null);

    useEffect(() => {
        entriesRef.current = null;
        setEntries(null);
        setStatus(LOAD_STATUS.LOADING);
        setStale(false);
    }, [organizationSlug]);

    useEffect(() => {
        if (!organizationSlug) {
            return undefined;
        }

        let cancelled = false;

        Promise.resolve(window.api?.timeEntries?.list(organizationSlug)).then((result) => {
            if (cancelled) {
                return;
            }

            if (result?.ok) {
                entriesRef.current = result.entries;
                setEntries(result.entries);
                setStatus(result.entries.length === 0 ? LOAD_STATUS.EMPTY : LOAD_STATUS.READY);
                setStale(false);

                return;
            }

            if (entriesRef.current) {
                setStale(true);

                return;
            }

            setStatus(LOAD_STATUS.ERROR);
        });

        return () => {
            cancelled = true;
        };
    }, [organizationSlug, reloadToken, retryToken]);

    const retry = useCallback(() => {
        if (!entriesRef.current) {
            setStatus(LOAD_STATUS.LOADING);
        }

        setRetryToken((token) => token + 1);
    }, []);

    return { entries, status, stale, retry };
}
