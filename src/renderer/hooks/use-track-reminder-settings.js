import { useCallback, useEffect, useRef, useState } from 'react';
import { useToasts } from '@/renderer/contexts/ToastProvider';

export default function useTrackReminderSettings() {
    const toasts = useToasts();
    const [settings, setSettings] = useState(null);
    const confirmedRef = useRef(null);
    const requestsRef = useRef({ enabled: 0, firstReminderMinutes: 0 });
    const mountedRef = useRef(true);
    const toastsRef = useRef(toasts);

    toastsRef.current = toasts;

    const confirm = useCallback((next) => {
        confirmedRef.current = next;
        setSettings(next);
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
                const started = Object.values(requestsRef.current).some((count) => count > 0);

                if (cancelled || started || !result?.ok) {
                    return;
                }

                confirm(result.settings);
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [confirm]);

    useEffect(() => {
        const unsubscribe = window.api?.trackReminder?.onSettingsChanged?.(confirm);

        return () => unsubscribe?.();
    }, [confirm]);

    const write = useCallback(async (field, value, call) => {
        const id = ++requestsRef.current[field];

        setSettings((current) => (current ? { ...current, [field]: value } : current));

        let result = null;

        try {
            result = await call(value);
        } catch {
            result = null;
        }

        if (result?.ok) {
            confirmedRef.current = result.settings;
        }

        if (id !== requestsRef.current[field]) {
            return undefined;
        }

        if (!result?.ok) {
            toastsRef.current?.push({
                kind: 'track-reminder',
                tone: 'warning',
                title: "Couldn't update the reminder",
                duration: 4000
            });
        }

        if (!mountedRef.current) {
            return undefined;
        }

        const settled = result?.ok ? result.settings[field] : confirmedRef.current?.[field];

        setSettings((current) => (current ? { ...current, [field]: settled } : current));

        return settled;
    }, []);

    const setEnabled = useCallback(
        (next) => write('enabled', next, (value) => window.api.trackReminder.setEnabled(value)),
        [write]
    );

    const setFirstReminderMinutes = useCallback(
        (minutes) =>
            write('firstReminderMinutes', minutes, (value) =>
                window.api.trackReminder.setFirstReminderMinutes(value)
            ),
        [write]
    );

    return { settings, setEnabled, setFirstReminderMinutes };
}
