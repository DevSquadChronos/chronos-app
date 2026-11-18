import { useCallback, useEffect, useState } from 'react';

const IDLE = { status: 'loading', projects: [] };

export default function useCreatableProjects(organizationSlug, open) {
    const [state, setState] = useState(IDLE);
    const [retryToken, setRetryToken] = useState(0);

    useEffect(() => {
        if (!open || !organizationSlug) {
            setState(IDLE);

            return undefined;
        }

        let cancelled = false;

        setState(IDLE);

        Promise.resolve(window.api?.projects?.list?.(organizationSlug))
            .catch(() => null)
            .then((result) => {
                if (cancelled) {
                    return;
                }

                if (!result?.ok) {
                    setState({ status: 'error', projects: [] });

                    return;
                }

                setState({
                    status: result.projects.length === 0 ? 'empty' : 'ready',
                    projects: result.projects
                });
            });

        return () => {
            cancelled = true;
        };
    }, [organizationSlug, open, retryToken]);

    const retry = useCallback(() => setRetryToken((token) => token + 1), []);

    return { ...state, retry };
}
