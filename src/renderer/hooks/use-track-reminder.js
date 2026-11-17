import { useCallback, useEffect, useRef, useState } from 'react';
import { useToasts } from '@/renderer/contexts/ToastProvider';

export default function useTrackReminder() {
    const toasts = useToasts();
    const [enabled, setEnabledState] = useState(null);
    const enabledRef = useRef(null);
    const requestRef = useRef(0);
    const mountedRef = useRef(true);
    const toastsRef = useRef(toasts);

    toastsRef.current = toasts;

    const apply = useCallback((value) => {
        enabledRef.current = value;
        setEnabledState(value);
    }, []);

    useEffect(() => {
        mountedRef.current = true;

        return () => {
            mountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        let cancelled = false;

        Promise.resolve(window.api?.trackReminder?.getSettings?.())
            .then((result) => {
                if (cancelled || requestRef.current > 0 || !result?.ok) return;

                apply(result.settings.enabled);
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [apply]);

    useEffect(() => {
        const unsubscribe = window.api?.trackReminder?.onSettingsChanged?.((settings) =>
            apply(settings.enabled)
        );

        return () => unsubscribe?.();
    }, [apply]);

    const setEnabled = useCallback(
        async (next) => {
            const previous = enabledRef.current;
            const id = ++requestRef.current;

            apply(next);

            let result = null;

            try {
                result = await window.api.trackReminder.setEnabled(next);
            } catch {
                result = null;
            }

            if (id !== requestRef.current || !mountedRef.current) return;

            if (result?.ok) {
                apply(result.settings.enabled);
                return;
            }

            apply(previous);
            toastsRef.current?.push({
                kind: 'track-reminder',
                tone: 'warning',
                title: "Couldn't update the reminder",
                duration: 4000
            });
        },
        [apply]
    );

    return { enabled, setEnabled };
}
