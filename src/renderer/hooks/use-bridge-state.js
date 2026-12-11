import { useEffect, useRef, useState } from 'react';

export default function useBridgeState({ read, subscribe, onPush, initial = null }) {
    const [value, setValue] = useState(initial);
    const handlers = useRef({ read, subscribe, onPush });

    handlers.current = { read, subscribe, onPush };

    useEffect(() => {
        let cancelled = false;

        Promise.resolve(handlers.current.read?.()).then((result) => {
            if (cancelled || result === undefined) {
                return;
            }

            setValue(result);
        });

        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        const unsubscribe = handlers.current.subscribe?.((pushed) => {
            setValue(pushed);
            handlers.current.onPush?.(pushed);
        });

        return () => unsubscribe?.();
    }, []);

    return value;
}
