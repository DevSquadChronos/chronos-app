import { useTranslation } from 'react-i18next';
import { Card } from '@/renderer/components/ui/card';
import { Progress } from '@/renderer/components/ui/progress';
import { Skeleton } from '@/renderer/components/ui/skeleton';
import { cn } from '@/renderer/lib/utils';
import { formatDurationShort } from '@/renderer/lib/utils';

const CARD_CLASSES = 'gap-0 px-5 py-5';

const TREND_CLASSES = {
    up: 'text-success-ink',
    down: 'text-danger-ink'
};

export function StatCardSkeleton() {
    return (
        <Card className={CARD_CLASSES}>
            <Skeleton className="h-4 w-28" />
            <Skeleton className="mt-4 h-8 w-24" />
            <Skeleton className="mt-3 h-4 w-40" />
        </Card>
    );
}

export default function StatCard({
    label,
    valueMs,
    note = null,
    noteLoading = false,
    footnote = null,
    icon: Icon = null,
    tone = 'default',
    trend = null,
    goal = null,
    className
}) {
    const { t } = useTranslation();
    const brand = tone === 'brand';

    return (
        <Card
            data-tone={tone}
            className={cn(
                CARD_CLASSES,
                brand && 'bg-brand-wave border-transparent text-white',
                className
            )}
        >
            <div className="flex items-center justify-between gap-3">
                <p
                    className={cn(
                        'text-xs font-bold tracking-[0.08em] uppercase',
                        brand ? 'text-brand-thistle' : 'text-ink-muted'
                    )}
                >
                    {label}
                </p>
                {Icon && (
                    <Icon
                        aria-hidden="true"
                        className={cn('size-5', brand ? 'text-brand-thistle' : 'text-brand-text')}
                    />
                )}
            </div>
            <p
                className={cn(
                    'mt-3 truncate text-[30px] leading-tight font-extrabold tracking-[-0.02em] tabular-nums',
                    !brand && 'text-ink'
                )}
            >
                {formatDurationShort(valueMs) || '0m'}
            </p>
            {noteLoading && <Skeleton className={cn('mt-2 h-4 w-40', brand && 'bg-white/20')} />}
            {note && (
                <p
                    className={cn(
                        'mt-1 text-sm font-semibold',
                        brand ? 'text-white/80' : (TREND_CLASSES[trend] ?? 'text-ink-muted')
                    )}
                >
                    {note}
                </p>
            )}
            {footnote && (
                <p className={cn('mt-0.5 text-xs', brand ? 'text-white/70' : 'text-ink-muted')}>
                    {footnote}
                </p>
            )}
            {goal && (
                <Progress
                    value={goal.value}
                    aria-label={t('{{label}} progress', { label })}
                    className={cn('mt-4 h-1.5', brand && 'bg-white/20')}
                    indicatorClassName={cn('duration-300', brand && 'bg-white')}
                />
            )}
        </Card>
    );
}
