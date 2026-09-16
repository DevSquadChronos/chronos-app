import { useEffect, useState } from 'react';

export default function useSyncStatus() {
    const [status, setStatus] = useState(null);

    useEffect(() => {
        let cancelled = false;

        window.api?.sync?.getStatus()?.then((value) => {
            if (cancelled) return;
            setStatus(value);
        });

        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        const unsubscribe = window.api?.sync?.onStateChanged((value) => setStatus(value));

        return () => unsubscribe?.();
    }, []);

    return status;
}
