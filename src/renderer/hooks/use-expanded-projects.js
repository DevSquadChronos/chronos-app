import { useCallback, useState } from 'react';

/**
 * @returns {{
 *   isExpanded: (projectId: number) => boolean,
 *   toggle: (projectId: number) => void,
 *   expand: (projectId: number) => void
 * }}
 */
export default function useExpandedProjects() {
    const [expandedIds, setExpandedIds] = useState(() => new Set());

    const toggle = useCallback((projectId) => {
        setExpandedIds((current) => {
            const next = new Set(current);

            if (next.has(projectId)) {
                next.delete(projectId);
            } else {
                next.add(projectId);
            }

            return next;
        });
    }, []);

    const expand = useCallback((projectId) => {
        setExpandedIds((current) => {
            if (current.has(projectId)) {
                return current;
            }

            return new Set(current).add(projectId);
        });
    }, []);

    const isExpanded = (projectId) => expandedIds.has(projectId);

    return { isExpanded, toggle, expand };
}
