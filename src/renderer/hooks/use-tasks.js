import { useCallback, useEffect, useRef, useState } from 'react';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import { LOAD_STATUS } from '@/renderer/lib/status';

export default function useTasks(organizationSlug, organizationsStatus, reloadToken = 0) {
    const [tasks, setTasks] = useState([]);
    const [status, setStatus] = useState(LOAD_STATUS.LOADING);
    const [error, setError] = useState(null);
    const [stale, setStale] = useState(false);
    const [retryToken, setRetryToken] = useState(0);
    const [tasksSlug, setTasksSlug] = useState(organizationSlug);

    if (tasksSlug !== organizationSlug) {
        setTasksSlug(organizationSlug);
        setTasks([]);
        setStale(false);
        setError(null);
        setStatus(LOAD_STATUS.LOADING);
    }

    const loadedOrganizationSlugRef = useRef(null);
    const tasksRef = useRef([]);

    useEffect(() => {
        if (organizationsStatus === LOAD_STATUS.LOADING) {
            return undefined;
        }

        if (!organizationSlug) {
            loadedOrganizationSlugRef.current = null;
            tasksRef.current = [];
            setTasks([]);
            setStale(false);
            setStatus(
                organizationsStatus === LOAD_STATUS.ERROR ? LOAD_STATUS.ERROR : LOAD_STATUS.EMPTY
            );

            return undefined;
        }

        const isOrganizationChange = loadedOrganizationSlugRef.current !== organizationSlug;
        loadedOrganizationSlugRef.current = organizationSlug;

        if (isOrganizationChange) {
            tasksRef.current = [];
        }

        let cancelled = false;

        setStatus((current) =>
            isOrganizationChange || current !== LOAD_STATUS.READY ? LOAD_STATUS.LOADING : current
        );

        window.api?.tasks.list(organizationSlug).then((result) => {
            if (cancelled) {
                return;
            }

            if (!result?.ok) {
                if (tasksRef.current.length > 0) {
                    setStale(true);

                    return;
                }

                setTasks([]);
                setError(result?.error?.code ?? TASKS_ERROR_CODE.UNKNOWN_ERROR);
                setStatus(LOAD_STATUS.ERROR);

                return;
            }

            tasksRef.current = result.tasks;
            setTasks(result.tasks);
            setStale(false);
            setStatus(result.tasks.length === 0 ? LOAD_STATUS.EMPTY : LOAD_STATUS.READY);
        });

        return () => {
            cancelled = true;
        };
    }, [organizationSlug, organizationsStatus, reloadToken, retryToken]);

    const retry = useCallback(() => setRetryToken((token) => token + 1), []);

    const patchTask = useCallback((taskId, patch) => {
        if (!tasksRef.current.some((task) => task.id === taskId)) {
            return;
        }

        tasksRef.current = tasksRef.current.map((task) =>
            task.id === taskId ? { ...task, ...patch } : task
        );
        setTasks(tasksRef.current);
    }, []);

    const addTask = useCallback((task) => {
        tasksRef.current = [...tasksRef.current.filter((current) => current.id !== task.id), task];
        setTasks(tasksRef.current);
        setStatus((current) => (current === LOAD_STATUS.EMPTY ? LOAD_STATUS.READY : current));
    }, []);

    return { tasks, status, error, stale, retry, patchTask, addTask };
}
