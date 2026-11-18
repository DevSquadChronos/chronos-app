import { useEffect, useState } from 'react';

const EMPTY = new Map();

export default function useRecentDayTotals(organizationSlug, pastKeys, reloadToken = 0) {
    const [totals, setTotals] = useState(EMPTY);

    useEffect(() => {
        if (!organizationSlug || !pastKeys) {
            setTotals(EMPTY);

            return undefined;
        }

        let cancelled = false;

        Promise.resolve(window.api?.tasks?.recentDayTotals?.(organizationSlug))
            .then((entries) => {
                if (cancelled) {
                    return;
                }

                setTotals(
                    new Map(
                        (entries ?? []).map((entry) => [
                            `${entry.taskId}@${entry.day}`,
                            entry.trackedSeconds
                        ])
                    )
                );
            })
            .catch(() => {
                if (!cancelled) {
                    setTotals(EMPTY);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [organizationSlug, pastKeys, reloadToken]);

    return totals;
}
