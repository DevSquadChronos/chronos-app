import { useCallback, useEffect, useRef, useState } from 'react';
import { LOAD_STATUS } from '@/renderer/lib/status';
import { timezoneErrorMessage } from '@/renderer/lib/timezone-entries';

export default function useTimezoneSetting(organizationSlug, enabled) {
    const [state, setState] = useState(null);
    const [status, setStatus] = useState(LOAD_STATUS.LOADING);
    const [pending, setPending] = useState(undefined);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);
    const savingRef = useRef(false);

    useEffect(() => {
        if (!enabled || !organizationSlug) {
            return undefined;
        }

        let cancelled = false;

        setError(null);

        Promise.resolve(window.api?.timezone?.getState(organizationSlug))
            .then((result) => {
                if (cancelled) {
                    return;
                }

                if (result?.ok) {
                    setState(result.state);
                    setStatus(LOAD_STATUS.READY);

                    return;
                }

                setStatus(LOAD_STATUS.ERROR);
                setError(timezoneErrorMessage(result?.error?.code));
            })
            .catch(() => {
                if (!cancelled) {
                    setStatus(LOAD_STATUS.ERROR);
                    setError(timezoneErrorMessage());
                }
            });

        return () => {
            cancelled = true;
        };
    }, [organizationSlug, enabled]);

    const select = useCallback(
        async (value) => {
            if (savingRef.current || !organizationSlug || !state || value === state.custom) {
                return;
            }

            savingRef.current = true;
            setSaving(true);
            setPending(value);
            setError(null);

            try {
                const result = await window.api.timezone.set(organizationSlug, value);

                if (result?.ok) {
                    setState(result.state);
                } else {
                    setError(timezoneErrorMessage(result?.error?.code));
                }
            } catch {
                setError(timezoneErrorMessage());
            } finally {
                savingRef.current = false;
                setSaving(false);
                setPending(undefined);
            }
        },
        [organizationSlug, state]
    );

    const shown = state && pending !== undefined ? { ...state, custom: pending } : state;

    return { state: shown, status, saving, error, select };
}
