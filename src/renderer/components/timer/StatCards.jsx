import { CalendarDays, Clock, RotateCw, TrendingUp } from 'lucide-react';
import StatCard, { StatCardSkeleton } from '@/renderer/components/timer/StatCard';
import { Button } from '@/renderer/components/ui/button';
import { Card } from '@/renderer/components/ui/card';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import useTimeSummary from '@/renderer/hooks/use-time-summary';
import { LOAD_STATUS } from '@/renderer/lib/status';
import { formatDurationShort } from '@/renderer/lib/utils';

const GRID_CLASSES = 'grid gap-4 md:grid-cols-3';
const DAILY_GOAL_MS = 8 * 60 * 60 * 1000;

function comparisonTrend(currentSeconds, previousSeconds) {
    if (previousSeconds === 0 || currentSeconds === previousSeconds) {
        return null;
    }

    return currentSeconds > previousSeconds ? 'up' : 'down';
}

function comparisonNote(currentSeconds, previousSeconds, periodLabel) {
    if (previousSeconds === 0) {
        return `No time tracked last ${periodLabel}`;
    }

    const differenceMs = (currentSeconds - previousSeconds) * 1000;
    const sign = differenceMs < 0 ? '−' : '+';

    return `${sign}${formatDurationShort(Math.abs(differenceMs)) || '0m'} vs. last ${periodLabel}`;
}

export default function StatCards() {
    const { activeOrganizationSlug } = useOrganizations();
    const { tracking: trackingSlice } = useTimerWorkspace();
    const { tracking, elapsedMs, summaryToken } = trackingSlice;
    const {
        summary,
        status,
        stale,
        retry: onRetry
    } = useTimeSummary(activeOrganizationSlug, summaryToken);

    const tracksActiveOrganization =
        tracking !== null && tracking.organizationSlug === activeOrganizationSlug;
    const todayMs =
        Math.max(
            0,
            (summary?.todaySeconds ?? 0) * 1000 -
                (tracksActiveOrganization ? tracking.durationMs : 0)
        ) + (tracksActiveOrganization ? elapsedMs : 0);

    const goalPercent = Math.round((todayMs / DAILY_GOAL_MS) * 100);

    if (status === LOAD_STATUS.ERROR || (!summary && status !== LOAD_STATUS.LOADING)) {
        return (
            <Card className="flex flex-col items-center gap-3 px-5 py-6 text-center">
                <p className="text-sm text-ink-muted">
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
                <StatCard
                    label="Worked today"
                    icon={Clock}
                    tone="brand"
                    valueMs={todayMs}
                    note={`${goalPercent}% of 8h daily goal`}
                    goal={{ value: Math.min(100, goalPercent) }}
                />
                <StatCard
                    label="Tracked this week"
                    icon={CalendarDays}
                    trend={comparisonTrend(summary.weekSeconds, summary.previousWeekSeconds)}
                    valueMs={summary.weekSeconds * 1000}
                    note={comparisonNote(summary.weekSeconds, summary.previousWeekSeconds, 'week')}
                />
                <StatCard
                    label="Tracked this month"
                    icon={TrendingUp}
                    trend={comparisonTrend(summary.monthSeconds, summary.previousMonthSeconds)}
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
                    <span className="text-xs text-ink-muted">Not up to date</span>
                    <Button variant="link" size="xs" onClick={onRetry}>
                        Try again
                    </Button>
                </div>
            )}
        </div>
    );
}
