import { useCallback, useEffect, useState } from 'react';

export default function useIdlePrompt() {
    const [prompt, setPrompt] = useState(null);
    const [deciding, setDeciding] = useState(false);

    useEffect(() => {
        let cancelled = false;

        window.api?.idle.getPrompt().then((result) => {
            if (cancelled || !result?.ok) return;
            setPrompt(result.prompt);
        });

        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        const unsubscribe = window.api?.idle.onPromptChanged((value) => {
            setPrompt(value);
            setDeciding(false);
        });

        return () => unsubscribe?.();
    }, []);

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
            (episodeId) => answer((id) => window.api?.idle.working(id), episodeId),
            [answer]
        ),
        notWorking: useCallback(
            (episodeId) => answer((id) => window.api?.idle.notWorking(id), episodeId),
            [answer]
        )
    };
}
