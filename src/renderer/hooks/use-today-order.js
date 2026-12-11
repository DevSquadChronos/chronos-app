import { useCallback, useEffect, useState } from 'react';

const STORAGE_PREFIX = 'chronos-today-order:';

function isTaskId(value) {
    return Number.isInteger(value) && value > 0;
}

function readOrder(organizationSlug, dayKey) {
    if (!organizationSlug) {
        return [];
    }

    try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_PREFIX + organizationSlug));

        if (!stored || stored.day !== dayKey || !Array.isArray(stored.taskIds)) {
            return [];
        }

        if (!stored.taskIds.every(isTaskId)) {
            return [];
        }

        return [...new Set(stored.taskIds)];
    } catch {
        return [];
    }
}

function writeOrder(organizationSlug, dayKey, taskIds) {
    try {
        localStorage.setItem(
            STORAGE_PREFIX + organizationSlug,
            JSON.stringify({ day: dayKey, taskIds })
        );
    } catch {}
}

export default function useTodayOrder(organizationSlug, dayKey) {
    const [order, setOrder] = useState(() => readOrder(organizationSlug, dayKey));

    useEffect(() => {
        setOrder(readOrder(organizationSlug, dayKey));
    }, [organizationSlug, dayKey]);

    const saveOrder = useCallback(
        (taskIds) => {
            if (!organizationSlug) {
                return;
            }

            writeOrder(organizationSlug, dayKey, taskIds);
            setOrder(taskIds);
        },
        [organizationSlug, dayKey]
    );

    return { order, saveOrder };
}
