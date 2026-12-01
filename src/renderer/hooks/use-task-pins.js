import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TASK_PIN_ERROR_CODE } from '@/contracts/organizations';

const FAILURE_NOTICE = "Couldn't update your plan. Try again.";
const NOTICE_MS = 4000;

export default function useTaskPins(organizationSlug, tasks, patchTask, { onConfirmed } = {}) {
    const { t } = useTranslation();
    const entriesRef = useRef(new Map());
    const slugRef = useRef(organizationSlug);
    const [version, setVersion] = useState(0);
    const [notice, setNotice] = useState(null);
    const onConfirmedRef = useRef(onConfirmed);

    onConfirmedRef.current = onConfirmed;

    const rerender = useCallback(() => setVersion((current) => current + 1), []);

    useEffect(() => {
        slugRef.current = organizationSlug;
        entriesRef.current = new Map();
        setNotice(null);
        rerender();
    }, [organizationSlug, rerender]);

    useEffect(() => {
        if (!notice) {
            return undefined;
        }

        const timer = setTimeout(() => setNotice(null), NOTICE_MS);

        return () => clearTimeout(timer);
    }, [notice]);

    const pinnedByTaskId = useMemo(
        () => new Map(tasks.map((task) => [task.id, task.pinnedToday === true])),
        [tasks]
    );

    const send = useCallback(
        (taskId, pinned) => {
            const entries = entriesRef.current;

            Promise.resolve(window.api?.tasks?.setPinned?.(slugRef.current, taskId, pinned))
                .catch(() => null)
                .then((result) => {
                    if (entriesRef.current !== entries) {
                        return;
                    }

                    const entry = entries.get(taskId);

                    if (result?.ok) {
                        patchTask(taskId, { pinnedToday: result.pinnedToday });
                        setNotice(null);

                        if (entry && entry.desired !== result.pinnedToday) {
                            send(taskId, entry.desired);

                            return;
                        }

                        if (entry && entry.initial !== result.pinnedToday) {
                            onConfirmedRef.current?.(taskId, result.pinnedToday);
                        }
                    } else if (result?.error?.code === TASK_PIN_ERROR_CODE.NOT_FOUND) {
                        patchTask(taskId, { pinnedToday: false });
                    } else {
                        setNotice(t(FAILURE_NOTICE));
                    }

                    entries.delete(taskId);
                    rerender();
                });
        },
        [patchTask, rerender, t]
    );

    const setPinned = useCallback(
        (taskId, pinned) => {
            const entry = entriesRef.current.get(taskId);

            if (entry) {
                entry.desired = pinned;
                rerender();

                return;
            }

            entriesRef.current.set(taskId, {
                desired: pinned,
                initial: pinnedByTaskId.get(taskId) ?? false
            });
            rerender();
            send(taskId, pinned);
        },
        [send, rerender, pinnedByTaskId]
    );

    const isPinned = useCallback(
        (taskId) => {
            const entry = entriesRef.current.get(taskId);

            return entry ? entry.desired : (pinnedByTaskId.get(taskId) ?? false);
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- version re-keys isPinned, which reads a mutable ref
        [pinnedByTaskId, version]
    );

    return { isPinned, setPinned, notice };
}
