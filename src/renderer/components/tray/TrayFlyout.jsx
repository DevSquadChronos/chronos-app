import { useLayoutEffect, useRef, useState } from 'react';
import { TRAY_FLYOUT_WIDTH } from '@/contracts/tray';

const FLYOUT_MAX_HEIGHT = 320;

export default function TrayFlyout({ label, column, top, limit, children }) {
    const menuRef = useRef(null);
    const [marginTop, setMarginTop] = useState(top);
    const maxHeight = limit > 0 ? Math.min(FLYOUT_MAX_HEIGHT, limit) : FLYOUT_MAX_HEIGHT;

    useLayoutEffect(() => {
        const next =
            limit > 0 ? Math.max(0, Math.min(top, limit - menuRef.current.offsetHeight)) : top;

        setMarginTop(next);
    });

    return (
        <div
            ref={menuRef}
            role="menu"
            aria-label={label}
            data-menu-column={column}
            style={{ width: TRAY_FLYOUT_WIDTH, marginTop, maxHeight }}
            className="flex shrink-0 flex-col gap-1 overflow-y-auto rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-popup"
        >
            {children}
        </div>
    );
}
