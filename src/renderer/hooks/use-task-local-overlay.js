import { useEffect, useState } from 'react';

export default function useTaskLocalOverlay(organizationSlug, reloadToken = 0) {
    const [overlayByTaskId, setOverlayByTaskId] = useState({});

    useEffect(() => {
        if (!organizationSlug) {
            setOverlayByTaskId({});

            return undefined;
        }

        let cancelled = false;

        Promise.resolve(window.api?.tasks?.localOverlay?.(organizationSlug)).then((entries) => {
            if (cancelled || !entries) {
                return;
            }

            setOverlayByTaskId(Object.fromEntries(entries.map((entry) => [entry.taskId, entry])));
        });

        return () => {
            cancelled = true;
        };
    }, [organizationSlug, reloadToken]);

    return overlayByTaskId;
}
