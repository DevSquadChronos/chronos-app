import { useCallback, useEffect, useRef, useState } from 'react';
import { LOAD_STATUS } from '@/renderer/lib/status';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';

export default function useTasks(organizationSlug, organizationsStatus) {
    const [tasks, setTasks] = useState([]);
    const [status, setStatus] = useState(LOAD_STATUS.LOADING);
    const [error, setError] = useState(null);
    const [retryToken, setRetryToken] = useState(0);

    const loadedOrganizationSlugRef = useRef(null);

    useEffect(() => {
        if (organizationsStatus === LOAD_STATUS.LOADING) return undefined;

        if (!organizationSlug) {
            loadedOrganizationSlugRef.current = null;
            setTasks([]);
            setStatus(
                organizationsStatus === LOAD_STATUS.ERROR ? LOAD_STATUS.ERROR : LOAD_STATUS.EMPTY
            );
            return undefined;
        }

        const isOrganizationChange = loadedOrganizationSlugRef.current !== organizationSlug;
        loadedOrganizationSlugRef.current = organizationSlug;

        let cancelled = false;

        setStatus((current) =>
            isOrganizationChange || current !== LOAD_STATUS.READY ? LOAD_STATUS.LOADING : current
        );

        window.api?.tasks.list(organizationSlug).then((result) => {
            if (cancelled) return;

            if (!result?.ok) {
                setTasks([]);
                setError(result?.error?.code ?? TASKS_ERROR_CODE.UNKNOWN_ERROR);
                setStatus(LOAD_STATUS.ERROR);
                return;
            }

            setTasks(result.tasks);
            setStatus(result.tasks.length === 0 ? LOAD_STATUS.EMPTY : LOAD_STATUS.READY);
        });

        return () => {
            cancelled = true;
        };
    }, [organizationSlug, organizationsStatus, retryToken]);

    const retry = useCallback(() => setRetryToken((token) => token + 1), []);

    return { tasks, status, error, retry };
}
