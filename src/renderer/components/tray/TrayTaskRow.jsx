import { Check } from 'lucide-react';
import { cn } from '@/renderer/lib/utils';
import TrayMenuItem from './TrayMenuItem';

export default function TrayTaskRow({ row, value, onPick }) {
    return (
        <TrayMenuItem
            role="menuitemcheckbox"
            aria-checked={row.active}
            title={row.projectName}
            onClick={() => onPick(row)}
            className="pl-1.5"
        >
            <Check
                aria-hidden="true"
                strokeWidth={2.5}
                className={cn('size-3.5 shrink-0', !row.active && 'invisible')}
            />
            <span className="min-w-0 flex-1 truncate">{row.title}</span>
            <span
                data-slot="trailing"
                className="shrink-0 pl-3 text-muted-foreground tabular-nums group-hover/item:text-primary-foreground/80 group-focus-visible/item:text-primary-foreground/80"
            >
                {value}
            </span>
        </TrayMenuItem>
    );
}
