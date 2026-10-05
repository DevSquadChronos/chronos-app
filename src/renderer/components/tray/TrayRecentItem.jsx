import { cn, formatDurationShort } from '@/renderer/lib/utils';
import TrayMenuItem from './TrayMenuItem';

export default function TrayRecentItem({ task, onSelect }) {
    return (
        <TrayMenuItem
            aria-disabled={task.tracked || undefined}
            aria-current={task.tracked ? 'true' : undefined}
            onClick={task.tracked ? undefined : () => onSelect(task)}
        >
            <span className="min-w-0 flex-1 truncate">{task.title}</span>
            <span
                className={cn(
                    'w-[60px] shrink-0 text-right font-medium tabular-nums',
                    task.tracked ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-400'
                )}
            >
                {formatDurationShort(task.durationSeconds * 1000) || '0m'}
            </span>
        </TrayMenuItem>
    );
}
