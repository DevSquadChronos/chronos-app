import { useCallback, useEffect, useState } from 'react';
import { TRACKING_ERROR_CODE, TRACKING_STATUS } from '../../contracts/tracking';

function elapsedFrom(snapshot) {
    if (!snapshot) return 0;

    const open = snapshot.runningSince ? Date.now() - snapshot.runningSince : 0;

    return snapshot.accumulatedMs + Math.max(0, open);
}

export default function useTracking() {
    const [tracking, setTracking] = useState(null);
    const [error, setError] = useState(null);
    const [, setTick] = useState(0);

    const apply = useCallback((snapshot) => {
        setTracking(snapshot);
    }, []);

    useEffect(() => {
        let cancelled = false;

        window.api?.tracking.getState().then((result) => {
            if (cancelled || !result?.ok) return;
            apply(result.tracking);
        });

        return () => {
            cancelled = true;
        };
    }, [apply]);

    useEffect(() => {
        const unsubscribe = window.api?.tracking.onStateChanged((snapshot) => apply(snapshot));

        return () => unsubscribe?.();
    }, [apply]);

    useEffect(() => {
        if (tracking?.status !== TRACKING_STATUS.RUNNING) return undefined;

        const id = setInterval(() => setTick((value) => value + 1), 1000);

        return () => clearInterval(id);
    }, [tracking]);

    const run = useCallback(
        async (command) => {
            const result = await command();

            if (!result?.ok) {
                setError(result?.error?.code ?? TRACKING_ERROR_CODE.UNKNOWN_ERROR);
                return result;
            }

            setError(null);
            apply(result.tracking);

            return result;
        },
        [apply]
    );

    return {
        tracking,
        elapsedMs: elapsedFrom(tracking),
        error,
        start: useCallback((input) => run(() => window.api.tracking.start(input)), [run]),
        discard: useCallback(() => run(() => window.api.tracking.discard()), [run]),
        pause: useCallback(() => run(() => window.api.tracking.pause()), [run]),
        resume: useCallback(() => run(() => window.api.tracking.resume()), [run]),
        switchTask: useCallback((input) => run(() => window.api.tracking.switchTask(input)), [run])
    };
}
