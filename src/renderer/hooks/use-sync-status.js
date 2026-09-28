import useBridgeState from '@/renderer/hooks/use-bridge-state';

export default function useSyncStatus() {
    return useBridgeState({
        read: () => window.api?.sync?.getStatus(),
        subscribe: (callback) => window.api?.sync?.onStateChanged(callback)
    });
}
