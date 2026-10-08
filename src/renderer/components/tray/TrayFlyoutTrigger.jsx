import { ChevronLeft, ChevronRight } from 'lucide-react';
import TrayMenuItem from './TrayMenuItem';

export default function TrayFlyoutTrigger({ kind, side, expanded, children, ...props }) {
    const Chevron = side === 'left' ? ChevronLeft : ChevronRight;
    const chevron = <Chevron aria-hidden="true" className="size-4 shrink-0" />;

    return (
        <TrayMenuItem
            data-flyout-trigger={kind}
            aria-haspopup="menu"
            aria-expanded={expanded}
            {...props}
        >
            {side === 'left' && chevron}
            {children}
            {side !== 'left' && chevron}
        </TrayMenuItem>
    );
}
