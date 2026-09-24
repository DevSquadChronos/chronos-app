import { RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import StatCard, { StatCardSkeleton } from '@/components/timer/StatCard';
import { formatDurationShort } from '@/lib/utils';
import { LOAD_STATUS } from '@/lib/status';

const GRID_CLASSES = 'grid gap-4 md:grid-cols-3';

function comparisonNote(currentSeconds, previousSeconds, periodLabel) {
    if (previousSeconds === 0) return `No time tracked last ${periodLabel}`;

    const differenceMs = (currentSeconds - previousSeconds) * 1000;
    const sign = differenceMs < 0 ? '−' : '+';

    return `${sign}${formatDurationShort(Math.abs(differenceMs)) || '0m'} vs. last ${periodLabel}`;
}

export default function StatCards({ summary, status, stale = false, todayMs = 0, onRetry }) {
    if (status === LOAD_STATUS.ERROR || (!summary && status !== LOAD_STATUS.LOADING)) {
        return (
            <Card className="flex flex-col items-center gap-3 px-5 py-6 text-center">
                <p className="text-sm text-muted-foreground">
                    Your tracked totals are unavailable right now.
                </p>
                <Button variant="outline-neutral" size="sm" onClick={onRetry}>
                    <RotateCw />
                    Try again
                </Button>
            </Card>
        );
    }

    if (!summary) {
        return (
            <div className={GRID_CLASSES}>
                <StatCardSkeleton />
                <StatCardSkeleton />
                <StatCardSkeleton />
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-2">
            <div className={GRID_CLASSES}>
                <StatCard label="Worked today" valueMs={todayMs} />
                <StatCard
                    label="Tracked this week"
                    valueMs={summary.weekSeconds * 1000}
                    note={comparisonNote(summary.weekSeconds, summary.previousWeekSeconds, 'week')}
                />
                <StatCard
                    label="Tracked this month"
                    valueMs={summary.monthSeconds * 1000}
                    note={comparisonNote(
                        summary.monthSeconds,
                        summary.previousMonthSeconds,
                        'month'
                    )}
                />
            </div>

            {stale && (
                <div className="flex items-center justify-center gap-2" role="status">
                    <span className="text-xs text-muted-foreground">Not up to date</span>
                    <Button variant="link" size="xs" onClick={onRetry}>
                        Try again
                    </Button>
                </div>
            )}
        </div>
    );
}
