import { useCallback, useEffect, useRef, useState } from 'react';
import { useToasts } from '@/renderer/contexts/ToastProvider';

export default function useTrackReminder() {
    const toasts = useToasts();
    const [enabled, setEnabledState] = useState(null);
    const confirmedRef = useRef(null);
    const requestRef = useRef(0);
    const mountedRef = useRef(true);
    const toastsRef = useRef(toasts);

    toastsRef.current = toasts;

    const confirm = useCallback((value) => {
        confirmedRef.current = value;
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

                confirm(result.settings.enabled);
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [confirm]);

    useEffect(() => {
        const unsubscribe = window.api?.trackReminder?.onSettingsChanged?.((settings) =>
            confirm(settings.enabled)
        );

        return () => unsubscribe?.();
    }, [confirm]);

    const setEnabled = useCallback(async (next) => {
        const id = ++requestRef.current;

        setEnabledState(next);

        let result = null;

        try {
            result = await window.api.trackReminder.setEnabled(next);
        } catch {
            result = null;
        }

        if (result?.ok) confirmedRef.current = result.settings.enabled;

        if (id !== requestRef.current || !mountedRef.current) return;

        if (result?.ok) {
            setEnabledState(result.settings.enabled);
            return;
        }

        setEnabledState(confirmedRef.current);
        toastsRef.current?.push({
            kind: 'track-reminder',
            tone: 'warning',
            title: "Couldn't update the reminder",
            duration: 4000
        });
    }, []);

    return { enabled, setEnabled };
}
