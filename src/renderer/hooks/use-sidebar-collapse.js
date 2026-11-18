import { useCallback, useEffect, useRef, useState } from 'react';

const AUTO_COLLAPSE_BREAKPOINT = 960;

function isNarrow() {
    return window.innerWidth < AUTO_COLLAPSE_BREAKPOINT;
}

export default function useSidebarCollapse() {
    const [collapsed, setCollapsed] = useState(isNarrow);
    const [isNarrowViewport, setIsNarrowViewport] = useState(isNarrow);
    const manuallyCollapsedRef = useRef(false);

    useEffect(() => {
        function handleResize() {
            setIsNarrowViewport(isNarrow());

            if (manuallyCollapsedRef.current) {
                return;
            }

            setCollapsed(isNarrow());
        }

        window.addEventListener('resize', handleResize);

        return () => window.removeEventListener('resize', handleResize);
    }, []);

    function setManualCollapsed(next) {
        manuallyCollapsedRef.current = next;
        setCollapsed(next);
    }

    const collapse = useCallback(() => setManualCollapsed(true), []);
    const expand = useCallback(() => setManualCollapsed(false), []);

    const toggle = useCallback(() => {
        setCollapsed((current) => {
            const next = !current;
            manuallyCollapsedRef.current = next;

            return next;
        });
    }, []);

    return { collapsed, collapse, expand, toggle, isNarrowViewport };
}
