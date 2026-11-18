import { useTranslation } from 'react-i18next';
import { TIMER_STATUS } from '@/renderer/lib/status';
import { cn } from '@/renderer/lib/utils';

const BADGES = {
    [TIMER_STATUS.IDLE]: {
        labelKey: 'timer.statusBadge.idle',
        pill: 'bg-sunken text-ink-muted',
        dot: 'bg-ink-muted'
    },
    [TIMER_STATUS.RUNNING]: {
        labelKey: 'timer.statusBadge.running',
        pill: 'bg-live/10 text-live',
        dot: 'bg-live motion-safe:animate-pulse'
    },
    [TIMER_STATUS.PAUSED]: {
        labelKey: 'timer.statusBadge.paused',
        pill: 'bg-amber-50 text-amber-800 dark:bg-amber-300/15 dark:text-amber-200',
        dot: 'bg-amber-500'
    }
};

export default function TimerStatusBadge({ status }) {
    const { t } = useTranslation();
    const badge = BADGES[status] ?? BADGES[TIMER_STATUS.IDLE];

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tracking-wide uppercase',
                badge.pill
            )}
        >
            <span className={cn('size-1.5 rounded-full', badge.dot)} aria-hidden="true" />
            {t(badge.labelKey)}
        </span>
    );
}
