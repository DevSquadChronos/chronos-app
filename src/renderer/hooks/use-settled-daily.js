import { useCallback, useEffect, useRef, useState } from 'react';

const STORAGE_PREFIX = 'chronos-settled-today:';
const SETTLE_TTL_MS = 10 * 60_000;
const SERVER_TOLERANCE_MS = 1000;
export const MIN_SETTLED_MS = 1000;
const EMPTY = new Map();

function isFloor(value) {
    return (
        value !== null &&
        typeof value === 'object' &&
        Number.isFinite(value.ms) &&
        value.ms >= 0 &&
        Number.isFinite(value.at)
    );
}

function readFloors(organizationSlug, dayKey) {
    if (!organizationSlug) {
        return new Map();
    }

    try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_PREFIX + organizationSlug));

        if (!stored || stored.day !== dayKey || typeof stored.byTaskId !== 'object') {
            return new Map();
        }

        return new Map(
            Object.entries(stored.byTaskId)
                .map(([taskId, floor]) => [Number(taskId), floor])
                .filter(([taskId, floor]) => Number.isInteger(taskId) && isFloor(floor))
        );
    } catch {
        return new Map();
    }
}

function writeFloors(organizationSlug, dayKey, floors) {
    try {
        localStorage.setItem(
            STORAGE_PREFIX + organizationSlug,
            JSON.stringify({ day: dayKey, byTaskId: Object.fromEntries(floors) })
        );
    } catch {}
}

export default function useSettledDaily(organizationSlug, dayKey, trackedTaskId, liveMs, tasks) {
    const key = `${organizationSlug}:${dayKey}`;
    const [state, setState] = useState(() => ({
        key,
        floors: readFloors(organizationSlug, dayKey)
    }));
    const liveMsRef = useRef(liveMs);

    if (state.key !== key) {
        setState({ key, floors: readFloors(organizationSlug, dayKey) });
    }

    useEffect(() => {
        liveMsRef.current = liveMs;
    });

    useEffect(() => {
        if (!organizationSlug || trackedTaskId === null) {
            return undefined;
        }

        const started = readFloors(organizationSlug, dayKey);

        if (!started.has(trackedTaskId)) {
            started.set(trackedTaskId, { ms: MIN_SETTLED_MS, at: Date.now() });
            writeFloors(organizationSlug, dayKey, started);
            setState((current) => (current.key === key ? { key, floors: started } : current));
        }

        function settle() {
            const floors = readFloors(organizationSlug, dayKey);

            floors.set(trackedTaskId, {
                ms: Math.max(liveMsRef.current, MIN_SETTLED_MS),
                at: Date.now()
            });
            writeFloors(organizationSlug, dayKey, floors);

            return floors;
        }

        window.addEventListener('pagehide', settle);

        return () => {
            window.removeEventListener('pagehide', settle);

            const floors = settle();

            setState((current) => (current.key === key ? { key, floors } : current));
        };
    }, [organizationSlug, dayKey, trackedTaskId, key]);

    const floors = state.key === key ? state.floors : EMPTY;

    useEffect(() => {
        if (!organizationSlug || floors.size === 0) {
            return;
        }

        const caughtUp = tasks
            .filter((task) => {
                const floor = floors.get(task.id);

                return (
                    floor &&
                    floor.ms > MIN_SETTLED_MS &&
                    task.trackedSecondsToday * 1000 >= floor.ms - SERVER_TOLERANCE_MS
                );
            })
            .map((task) => task.id);

        if (caughtUp.length === 0) {
            return;
        }

        const stored = readFloors(organizationSlug, dayKey);

        caughtUp.forEach((taskId) => stored.delete(taskId));
        writeFloors(organizationSlug, dayKey, stored);

        setState((current) => {
            if (current.key !== key) {
                return current;
            }

            const remaining = new Map(current.floors);

            caughtUp.forEach((taskId) => remaining.delete(taskId));

            return { key, floors: remaining };
        });
    }, [organizationSlug, dayKey, key, tasks, floors]);

    return useCallback(
        (taskId) => {
            const floor = floors.get(taskId);

            if (!floor) {
                return 0;
            }

            return floor.ms <= MIN_SETTLED_MS || Date.now() - floor.at < SETTLE_TTL_MS
                ? floor.ms
                : 0;
        },
        [floors]
    );
}
