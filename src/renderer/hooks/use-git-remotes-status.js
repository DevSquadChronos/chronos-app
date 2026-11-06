import useBridgeState from '@/renderer/hooks/use-bridge-state';

const INITIAL_STATUS = { unmonitoredFolders: [] };

export default function useGitRemotesStatus() {
    return useBridgeState({
        read: () => window.api?.gitRemotes?.getStatus(),
        subscribe: (callback) => window.api?.gitRemotes?.onStatusChanged(callback),
        initial: INITIAL_STATUS
    });
}
