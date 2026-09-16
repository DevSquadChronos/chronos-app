import { useCallback, useState } from 'react';
import useBridgeState from '@/hooks/use-bridge-state';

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
        keep: useCallback(
            (episodeId) => answer((id) => window.api?.idle?.keep(id), episodeId),
            [answer]
        ),
        discard: useCallback(
            (episodeId) => answer((id) => window.api?.idle?.discard(id), episodeId),
            [answer]
        )
    };
}
