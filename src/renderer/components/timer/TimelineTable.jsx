import { Clock, Pencil, RotateCw } from 'lucide-react';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { startOfDay } from '@/helpers/periods';
import { formatClock } from '@/helpers/relative-day';
import { formatZonedDate } from '@/helpers/timezone';
import { Button } from '@/renderer/components/ui/button';
import { Card } from '@/renderer/components/ui/card';
import { Skeleton } from '@/renderer/components/ui/skeleton';
import {
    Table,
    TableBody,
    TableCell,
    TableFooter,
    TableHead,
    TableHeader,
    TableRow
} from '@/renderer/components/ui/table';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import useDayKey from '@/renderer/hooks/use-day-key';
import useTimeEntries from '@/renderer/hooks/use-time-entries';
import i18n from '@/renderer/lib/i18n';
import { localeTag } from '@/renderer/lib/locale';
import { LOAD_STATUS } from '@/renderer/lib/status';
import { buildTimelineRows, projectColor } from '@/renderer/lib/timeline';
import { TrustedDate } from '@/renderer/lib/trusted-clock';
import { cn, formatDurationShort } from '@/renderer/lib/utils';

const HEADING_ID = 'todays-timeline-heading';

const COLUMNS = [
    { id: 'project', labelKey: 'Project' },
    { id: 'task', labelKey: 'Task' },
    { id: 'started', labelKey: 'Started', numeric: true },
    { id: 'ended', labelKey: 'Ended', numeric: true },
    { id: 'total', labelKey: 'Total', numeric: true },
    { id: 'action', labelKey: 'Action', hidden: true }
];

function entriesLabel(t, count) {
    if (count === 0) {
        return t('No entries yet');
    }

    const day = formatZonedDate(
        new TrustedDate(),
        { month: 'long', day: 'numeric' },
        undefined,
        localeTag(i18n.language)
    );

    return t('{{count}} entries · {{day}}', { count, day });
}

function Shell({ meta = null, children }) {
    const { t } = useTranslation();

    return (
        <section aria-labelledby={HEADING_ID} className="flex flex-col gap-3 pt-2">
            <div>
                <h2
                    id={HEADING_ID}
                    className="text-xl leading-tight font-extrabold tracking-[-0.01em] text-ink"
                >
                    {t("Today's timeline")}
                </h2>
                {meta && <p className="mt-0.5 text-sm text-ink-body">{meta}</p>}
            </div>
            {children}
        </section>
    );
}

function TimelineSkeleton() {
    return (
        <Card className="gap-3 px-5 py-5">
            {[0, 1, 2, 3].map((row) => (
                <Skeleton key={row} className="h-8 w-full" />
            ))}
        </Card>
    );
}

function EmptyTimeline() {
    const { t } = useTranslation();

    return (
        <Card className="items-center gap-2 border-dashed px-6 py-10 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-brand-subtle text-brand-text">
                <Clock className="size-5" aria-hidden="true" />
            </span>
            <p className="text-base font-bold text-ink">{t('No time tracked today')}</p>
            <p className="text-sm text-ink-muted">
                {t('Start a task from the sidebar and its entries show up here.')}
            </p>
        </Card>
    );
}

export default function TimelineTable() {
    const { t } = useTranslation();

    useDayKey();

    const { activeOrganizationSlug } = useOrganizations();
    const { tracking: trackingSlice } = useTimerWorkspace();
    const { tracking, summaryToken } = trackingSlice;
    const {
        entries,
        status,
        stale,
        retry: onRetry
    } = useTimeEntries(activeOrganizationSlug, summaryToken);

    const tracksActiveOrganization =
        tracking !== null && tracking.organizationSlug === activeOrganizationSlug;
    const rows = buildTimelineRows(entries ?? [], {
        dayStart: startOfDay(new TrustedDate()).getTime(),
        now: new TrustedDate().now(),
        tracking: tracksActiveOrganization ? tracking : null
    });
    const totalMs = rows.reduce((total, row) => total + row.durationMs, 0);

    const onEdit = useCallback(
        (row) => {
            if (!activeOrganizationSlug) {
                return;
            }

            void window.api?.timeEntries?.openProject(activeOrganizationSlug, row.projectId);
        },
        [activeOrganizationSlug]
    );

    if (status === LOAD_STATUS.ERROR) {
        return (
            <Shell>
                <Card className="items-center gap-3 px-5 py-6 text-center">
                    <p className="text-sm text-ink-muted">
                        {t('Your timeline is unavailable right now.')}
                    </p>
                    <Button variant="outline-neutral" size="sm" onClick={onRetry}>
                        <RotateCw />
                        {t('Try again')}
                    </Button>
                </Card>
            </Shell>
        );
    }

    if (status === LOAD_STATUS.LOADING) {
        return (
            <Shell>
                <TimelineSkeleton />
            </Shell>
        );
    }

    if (rows.length === 0) {
        return (
            <Shell meta={entriesLabel(t, 0)}>
                <EmptyTimeline />
            </Shell>
        );
    }

    return (
        <Shell meta={entriesLabel(t, rows.length)}>
            <div className="overflow-hidden rounded-2xl border border-line-strong bg-card">
                <Table className="min-w-[720px] table-fixed">
                    <TableHeader className="bg-table-head [&_tr]:border-0">
                        <TableRow className="hover:bg-transparent">
                            {COLUMNS.map((column) => (
                                <TableHead
                                    key={column.id}
                                    scope="col"
                                    className={cn(
                                        'h-11 text-xs font-bold tracking-[0.08em] text-white uppercase',
                                        column.numeric && 'w-24 text-right',
                                        column.id === 'project' && 'w-[30%]',
                                        column.hidden && 'w-14'
                                    )}
                                >
                                    {column.hidden ? (
                                        <span className="sr-only">{t(column.labelKey)}</span>
                                    ) : (
                                        t(column.labelKey)
                                    )}
                                </TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map((row) => (
                            <TableRow
                                key={row.id}
                                data-running={row.running ? 'true' : undefined}
                                className={cn(
                                    'border-border text-[13px] font-medium even:bg-sunken/60',
                                    row.running && 'bg-live/10 even:bg-live/10 hover:bg-live/15'
                                )}
                            >
                                <TableCell className="truncate">
                                    <span className="flex min-w-0 items-center gap-2">
                                        <span
                                            data-slot="project-swatch"
                                            aria-hidden="true"
                                            className="size-2 shrink-0 rounded-[2px]"
                                            style={{
                                                backgroundColor: row.isPto
                                                    ? 'var(--pto)'
                                                    : projectColor(row.projectId)
                                            }}
                                        />
                                        <span className="truncate text-ink" title={row.projectName}>
                                            {row.projectName}
                                        </span>
                                    </span>
                                </TableCell>
                                <TableCell
                                    className="truncate text-ink-body"
                                    title={row.taskTitle ?? undefined}
                                >
                                    {row.taskTitle ?? '—'}
                                </TableCell>
                                <TableCell className="text-right tabular-nums text-ink-body">
                                    {formatClock(row.startedAt)}
                                </TableCell>
                                <TableCell className="text-right tabular-nums text-ink-body">
                                    {row.endedAt === null ? '—' : formatClock(row.endedAt)}
                                </TableCell>
                                <TableCell
                                    className={cn(
                                        'text-right font-bold tabular-nums text-ink',
                                        row.running && 'text-live'
                                    )}
                                >
                                    {formatDurationShort(row.durationMs) || '0m'}
                                </TableCell>
                                <TableCell className="text-right">
                                    {row.projectId !== null && (
                                        <Button
                                            variant="ghost"
                                            size="icon-sm"
                                            className="text-ink-muted"
                                            aria-label={t('Edit entry for {{name}}', {
                                                name: row.taskTitle ?? row.projectName
                                            })}
                                            onClick={() => onEdit(row)}
                                        >
                                            <Pencil />
                                        </Button>
                                    )}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                    <TableFooter className="border-line-strong bg-table-foot">
                        <TableRow className="hover:bg-transparent">
                            <TableCell className="font-extrabold text-ink">{t('Total')}</TableCell>
                            <TableCell colSpan={3} />
                            <TableCell className="text-right font-extrabold tabular-nums text-ink">
                                {formatDurationShort(totalMs) || '0m'}
                            </TableCell>
                            <TableCell />
                        </TableRow>
                    </TableFooter>
                </Table>
            </div>

            {stale && (
                <div className="flex items-center justify-center gap-2" role="status">
                    <span className="text-xs text-ink-muted">{t('Not up to date')}</span>
                    <Button variant="link" size="xs" onClick={onRetry}>
                        {t('Try again')}
                    </Button>
                </div>
            )}
        </Shell>
    );
}
