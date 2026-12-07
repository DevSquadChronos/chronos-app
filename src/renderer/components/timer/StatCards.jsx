import { CalendarDays, Clock, RotateCw, TrendingUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatTimeboxMinutes } from '@/helpers/timebox';
import StatCard, { StatCardSkeleton } from '@/renderer/components/timer/StatCard';
import { Button } from '@/renderer/components/ui/button';
import { Card } from '@/renderer/components/ui/card';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import useDailyGoal from '@/renderer/hooks/use-daily-goal';
import useTimeSummary from '@/renderer/hooks/use-time-summary';
import { dailyGoalPercent, isWeekendGoal } from '@/renderer/lib/daily-goal';
import { LOAD_STATUS } from '@/renderer/lib/status';
import { formatDurationShort } from '@/renderer/lib/utils';

const GRID_CLASSES = 'grid gap-4 md:grid-cols-3';

function comparisonTrend(currentSeconds, previousSeconds) {
    if (previousSeconds === 0 || currentSeconds === previousSeconds) {
        return null;
    }

    return currentSeconds > previousSeconds ? 'up' : 'down';
}

function comparisonNote(t, currentSeconds, previousSeconds, period) {
    if (previousSeconds === 0) {
        return t(period === 'week' ? 'No time tracked last week' : 'No time tracked last month');
    }

    const differenceMs = (currentSeconds - previousSeconds) * 1000;
    const sign = differenceMs < 0 ? '−' : '+';
    const diff = `${sign}${formatDurationShort(Math.abs(differenceMs)) || '0m'}`;

    return t(period === 'week' ? '{{diff}} vs. last week' : '{{diff}} vs. last month', {
        diff
    });
}

export default function StatCards() {
    const { t } = useTranslation();
    const { activeOrganizationSlug } = useOrganizations();
    const { tracking: trackingSlice } = useTimerWorkspace();
    const { tracking, elapsedMs, summaryToken } = trackingSlice;
    const {
        summary,
        status,
        stale,
        retry: onRetry
    } = useTimeSummary(activeOrganizationSlug, summaryToken);
    const { goal: dailyGoal, status: goalStatus } = useDailyGoal(
        activeOrganizationSlug,
        summaryToken
    );

    const tracksActiveOrganization =
        tracking !== null && tracking.organizationSlug === activeOrganizationSlug;
    const todayMs =
        Math.max(
            0,
            (summary?.todaySeconds ?? 0) * 1000 -
                (tracksActiveOrganization ? tracking.durationMs : 0)
        ) + (tracksActiveOrganization ? elapsedMs : 0);

    const goalPercent = dailyGoal ? dailyGoalPercent(todayMs, dailyGoal) : null;
    const weekend = dailyGoal ? isWeekendGoal(dailyGoal) : false;

    if (status === LOAD_STATUS.ERROR || (!summary && status !== LOAD_STATUS.LOADING)) {
        return (
            <Card className="flex flex-col items-center gap-3 px-5 py-6 text-center">
                <p className="text-sm text-ink-muted">
                    {t('Your tracked totals are unavailable right now.')}
                </p>
                <Button variant="outline-neutral" size="sm" onClick={onRetry}>
                    <RotateCw />
                    {t('Try again')}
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
                    label={t('Worked today')}
                    icon={Clock}
                    tone="brand"
                    valueMs={todayMs}
                    note={
                        dailyGoal
                            ? `${t('{{percent}}% of {{goal}} daily goal', { percent: goalPercent, goal: formatTimeboxMinutes(dailyGoal.displayMinutes) })}${weekend ? '*' : ''}`
                            : null
                    }
                    footnote={weekend ? t('*expected for weekdays') : null}
                    noteLoading={goalStatus === LOAD_STATUS.LOADING}
                    goal={dailyGoal ? { value: Math.min(100, goalPercent) } : null}
                />
                <StatCard
                    label={t('Tracked this week')}
                    icon={CalendarDays}
                    trend={comparisonTrend(summary.weekSeconds, summary.previousWeekSeconds)}
                    valueMs={summary.weekSeconds * 1000}
                    note={comparisonNote(
                        t,
                        summary.weekSeconds,
                        summary.previousWeekSeconds,
                        'week'
                    )}
                />
                <StatCard
                    label={t('Tracked this month')}
                    icon={TrendingUp}
                    trend={comparisonTrend(summary.monthSeconds, summary.previousMonthSeconds)}
                    valueMs={summary.monthSeconds * 1000}
                    note={comparisonNote(
                        t,
                        summary.monthSeconds,
                        summary.previousMonthSeconds,
                        'month'
                    )}
                />
            </div>

            {stale && (
                <div className="flex items-center justify-center gap-2" role="status">
                    <span className="text-xs text-ink-muted">{t('Not up to date')}</span>
                    <Button variant="link" size="xs" onClick={onRetry}>
                        {t('Try again')}
                    </Button>
                </div>
            )}
        </div>
    );
}
