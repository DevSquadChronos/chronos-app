import { useEffect } from 'react';
import useBridgeState from '@/renderer/hooks/use-bridge-state';

export default function useSyncStatus() {
    const status = useBridgeState({
        read: () => window.api?.sync?.getStatus(),
        subscribe: (callback) => window.api?.sync?.onStateChanged(callback)
    });

    useEffect(() => {
        const recheck = () => window.api?.sync?.recheck();

        window.addEventListener('online', recheck);
        window.addEventListener('offline', recheck);

        return () => {
            window.removeEventListener('online', recheck);
            window.removeEventListener('offline', recheck);
        };
    }, []);

    return status;
}
