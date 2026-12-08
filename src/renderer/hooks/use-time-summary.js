import { useCallback, useEffect, useRef, useState } from 'react';
import { LOAD_STATUS } from '@/renderer/lib/status';

export default function useTimeSummary(organizationSlug, reloadToken = 0) {
    const [summary, setSummary] = useState(null);
    const [status, setStatus] = useState(LOAD_STATUS.LOADING);
    const [stale, setStale] = useState(false);
    const [retryToken, setRetryToken] = useState(0);

    const summaryRef = useRef(null);

    useEffect(() => {
        summaryRef.current = null;
        setSummary(null);
        setStatus(LOAD_STATUS.LOADING);
        setStale(false);
    }, [organizationSlug]);

    useEffect(() => {
        if (!organizationSlug) {
            return undefined;
        }

        let cancelled = false;

        Promise.resolve(window.api?.timeSummary?.get(organizationSlug)).then((result) => {
            if (cancelled) {
                return;
            }

            if (result?.ok) {
                summaryRef.current = result.summary;
                setSummary(result.summary);
                setStatus(LOAD_STATUS.READY);
                setStale(false);

                return;
            }

            if (summaryRef.current) {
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
        if (!summaryRef.current) {
            setStatus(LOAD_STATUS.LOADING);
        }

        setRetryToken((token) => token + 1);
    }, []);

    return { summary, status, stale, retry };
}
