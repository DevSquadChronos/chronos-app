import { useCallback, useEffect, useState } from 'react';
import { TRACKING_ERROR_CODE, TRACKING_STATUS } from '@/contracts/tracking';
import { TrustedDate } from '@/renderer/lib/trusted-clock';

const TICK_MS = 1000;

function elapsedFrom(snapshot) {
    if (!snapshot) {
        return 0;
    }

    const open = snapshot.runningSince ? new TrustedDate().now() - snapshot.runningSince : 0;

    return snapshot.durationMs + Math.max(0, open);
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
            if (cancelled || !result?.ok) {
                return;
            }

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
        if (tracking?.status !== TRACKING_STATUS.RUNNING || tracking.runningSince === null) {
            return undefined;
        }

        const runningSince = tracking.runningSince;
        let timer;

        function schedule() {
            const delay = TICK_MS - ((new TrustedDate().now() - runningSince) % TICK_MS);

            timer = setTimeout(() => {
                setTick((value) => value + 1);
                schedule();
            }, delay);
        }

        schedule();

        return () => clearTimeout(timer);
    }, [tracking?.status, tracking?.runningSince]);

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
        pause: useCallback(() => run(() => window.api.tracking.pause()), [run]),
        resume: useCallback(() => run(() => window.api.tracking.resume()), [run]),
        switchTask: useCallback((input) => run(() => window.api.tracking.switchTask(input)), [run])
    };
}
