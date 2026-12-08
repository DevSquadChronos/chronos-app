import { useCallback, useState } from 'react';
import useBridgeState from '@/renderer/hooks/use-bridge-state';

export default function useIdlePrompt() {
    const [deciding, setDeciding] = useState(false);

    const prompt = useBridgeState({
        read: () => window.api?.idle?.getPrompt().then((result) => result?.prompt ?? undefined),
        subscribe: (callback) => window.api?.idle?.onPromptChanged(callback),
        onPush: () => setDeciding(false)
    });

    const answer = useCallback(async (command, episodeId) => {
        setDeciding(true);

        try {
            await command(episodeId);
        } finally {
            setDeciding(false);
        }
    }, []);

    return {
        prompt,
        deciding,
        working: useCallback(
            (episodeId) => answer((id) => window.api?.idle?.working(id), episodeId),
            [answer]
        ),
        notWorking: useCallback(
            (episodeId) => answer((id) => window.api?.idle?.notWorking(id), episodeId),
            [answer]
        ),
        dismiss: useCallback(
            (episodeId) => answer((id) => window.api?.idle?.dismiss(id), episodeId),
            [answer]
        )
    };
}
