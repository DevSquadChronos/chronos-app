import { useEffect, useRef, useState } from 'react';
import useDayKey from '@/renderer/hooks/use-day-key';
import { isGoalCurrent, msUntilGoalDayEnds } from '@/renderer/lib/daily-goal';
import { LOAD_STATUS } from '@/renderer/lib/status';

const FOCUS_REFETCH_GAP_MS = 5_000;
const AFTER_MIDNIGHT_MS = 5_000;

export default function useDailyGoal(organizationSlug, reloadToken = 0) {
    const dayKey = useDayKey();
    const [entries, setEntries] = useState({});
    const [refreshToken, setRefreshToken] = useState(0);
    const requestRef = useRef({ startedAt: 0, inFlight: false });

    const storedGoal = organizationSlug ? entries[organizationSlug] : undefined;

    useEffect(() => {
        if (!organizationSlug) {
            return undefined;
        }

        let cancelled = false;

        requestRef.current = { startedAt: Date.now(), inFlight: true };

        Promise.resolve(window.api?.targetHours?.getDailyGoal(organizationSlug)).then((result) => {
            if (cancelled) {
                return;
            }

            requestRef.current.inFlight = false;
            setEntries((current) => ({
                ...current,
                [organizationSlug]: result?.ok ? result.goal : (current[organizationSlug] ?? null)
            }));
        });

        return () => {
            cancelled = true;
        };
    }, [organizationSlug, reloadToken, dayKey, refreshToken]);

    useEffect(() => {
        function refreshOnFocus() {
            const { startedAt, inFlight } = requestRef.current;

            if (inFlight || Date.now() - startedAt < FOCUS_REFETCH_GAP_MS) {
                return;
            }

            setRefreshToken((token) => token + 1);
        }

        window.addEventListener('focus', refreshOnFocus);

        return () => window.removeEventListener('focus', refreshOnFocus);
    }, []);

    useEffect(() => {
        if (!storedGoal) {
            return undefined;
        }

        const timer = setTimeout(
            () => setRefreshToken((token) => token + 1),
            msUntilGoalDayEnds(storedGoal) + AFTER_MIDNIGHT_MS
        );

        return () => clearTimeout(timer);
    }, [storedGoal, refreshToken]);

    if (storedGoal === undefined) {
        return { goal: null, status: LOAD_STATUS.LOADING };
    }

    const goal = storedGoal && isGoalCurrent(storedGoal) ? storedGoal : null;

    return { goal, status: goal ? LOAD_STATUS.READY : LOAD_STATUS.ERROR };
}
