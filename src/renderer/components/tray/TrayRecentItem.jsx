import { cn, formatDurationShort } from '@/renderer/lib/utils';
import TrayMenuItem from './TrayMenuItem';

export default function TrayRecentItem({ task, onSelect }) {
    return (
        <TrayMenuItem
            aria-disabled={task.tracked || undefined}
            aria-current={task.tracked ? 'true' : undefined}
            onClick={task.tracked ? undefined : () => onSelect(task)}
            className={cn(
                'h-6 gap-2 rounded-[4px] py-0 text-sm leading-5 text-slate-600 dark:text-slate-300',
                task.tracked &&
                    'h-7 bg-indigo-100 font-medium text-foreground aria-disabled:hover:bg-indigo-100 dark:bg-indigo-950 dark:text-foreground dark:aria-disabled:hover:bg-indigo-950'
            )}
        >
            <span className="min-w-0 flex-1 truncate">{task.title}</span>
            <span
                className={cn(
                    'w-[60px] shrink-0 text-right',
                    task.tracked ? 'text-foreground' : 'text-slate-400'
                )}
            >
                {formatDurationShort(task.durationSeconds * 1000) || '0m'}
            </span>
        </TrayMenuItem>
    );
}
