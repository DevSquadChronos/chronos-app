import { cn } from '@/renderer/lib/utils';
import { TIMER_STATUS } from '@/renderer/lib/status';

const BADGES = {
    [TIMER_STATUS.IDLE]: {
        label: 'Not tracking',
        pill: 'bg-muted text-muted-foreground',
        dot: 'bg-muted-foreground'
    },
    [TIMER_STATUS.READY]: {
        label: 'Ready to track',
        pill: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
        dot: 'bg-emerald-500'
    },
    [TIMER_STATUS.RUNNING]: {
        label: 'Tracking',
        pill: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
        dot: 'bg-emerald-500'
    },
    [TIMER_STATUS.PAUSED]: {
        label: 'Paused',
        pill: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
        dot: 'bg-amber-500'
    }
};

export default function TimerStatusBadge({ status }) {
    const badge = BADGES[status] ?? BADGES[TIMER_STATUS.IDLE];

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium',
                badge.pill
            )}
        >
            <span className={cn('size-1.5 rounded-full', badge.dot)} aria-hidden="true" />
            {badge.label}
        </span>
    );
}
