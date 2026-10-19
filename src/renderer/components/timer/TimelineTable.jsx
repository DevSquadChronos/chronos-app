import { useCallback } from 'react';
import { Pencil, RotateCw } from 'lucide-react';
import { Button } from '@/renderer/components/ui/button';
import { Card } from '@/renderer/components/ui/card';
import { Skeleton } from '@/renderer/components/ui/skeleton';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow
} from '@/renderer/components/ui/table';
import { TIMELINE_ROW_KIND, buildTimelineRows } from '@/renderer/lib/timeline';
import { cn, formatDurationShort } from '@/renderer/lib/utils';
import { LOAD_STATUS } from '@/renderer/lib/status';
import { startOfDay } from '@/helpers/periods';
import { TRACKING_STATUS } from '@/contracts/tracking';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import useTimeEntries from '@/renderer/hooks/use-time-entries';

const HEADING_ID = 'todays-timeline-heading';

const COLUMNS = [
    { label: 'Time Started', numeric: true },
    { label: 'Time Ended', numeric: true },
    { label: 'Total Time', numeric: true },
    { label: 'Project' },
    { label: 'Task' },
    { label: 'Action' }
];

function clockTime(iso) {
    const date = new Date(iso);

    return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function Shell({ children }) {
    return (
        <Card aria-labelledby={HEADING_ID} className="gap-0 px-5 py-5" role="region">
            <h2 id={HEADING_ID} className="text-base font-semibold">
                Today&apos;s timeline
            </h2>
            {children}
        </Card>
    );
}

function TimelineSkeleton() {
    return (
        <div className="mt-4 flex flex-col gap-3">
            {[0, 1, 2, 3].map((row) => (
                <Skeleton key={row} className="h-8 w-full" />
            ))}
        </div>
    );
}

export default function TimelineTable() {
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
        dayStart: startOfDay(new Date()).getTime(),
        now: Date.now(),
        runningSince:
            tracksActiveOrganization && tracking.status === TRACKING_STATUS.RUNNING
                ? tracking.runningSince
                : null
    });

    const onEdit = useCallback(
        (row) => {
            if (!activeOrganizationSlug) return;

            void window.api?.timeEntries?.openProject(activeOrganizationSlug, row.projectId);
        },
        [activeOrganizationSlug]
    );

    if (status === LOAD_STATUS.ERROR) {
        return (
            <Shell>
                <div className="mt-4 flex flex-col items-center gap-3 text-center">
                    <p className="text-sm text-muted-foreground">
                        Your timeline is unavailable right now.
                    </p>
                    <Button variant="outline-neutral" size="sm" onClick={onRetry}>
                        <RotateCw />
                        Try again
                    </Button>
                </div>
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
            <Shell>
                <p className="mt-4 text-sm text-muted-foreground">No time tracked today yet.</p>
            </Shell>
        );
    }

    return (
        <Shell>
            <div className="mt-4">
                <Table>
                    <TableHeader>
                        <TableRow className="border-slate-300 bg-slate-100 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-700/40 dark:hover:bg-slate-700/40">
                            {COLUMNS.map((column) => (
                                <TableHead
                                    key={column.label}
                                    scope="col"
                                    className={cn(column.numeric && 'text-right')}
                                >
                                    {column.label}
                                </TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map((row) => {
                            const untracked = row.kind === TIMELINE_ROW_KIND.GAP;

                            return (
                                <TableRow
                                    key={row.id}
                                    className={cn(untracked && 'text-muted-foreground')}
                                >
                                    <TableCell className="text-right tabular-nums">
                                        {clockTime(row.startedAt)}
                                    </TableCell>
                                    <TableCell className="text-right tabular-nums">
                                        {row.endedAt === null ? (
                                            <span className="text-muted-foreground">Running</span>
                                        ) : (
                                            clockTime(row.endedAt)
                                        )}
                                    </TableCell>
                                    <TableCell className="text-right tabular-nums">
                                        {formatDurationShort(row.durationMs) || '0m'}
                                    </TableCell>
                                    <TableCell className="max-w-[16rem] truncate">
                                        {untracked ? 'Not Working' : row.projectName}
                                    </TableCell>
                                    <TableCell className="max-w-[20rem] truncate">
                                        {untracked ? 'Not Working' : (row.taskTitle ?? '—')}
                                    </TableCell>
                                    <TableCell>
                                        {!untracked && row.projectId !== null && (
                                            <Button
                                                variant="ghost"
                                                size="icon-sm"
                                                aria-label={`Edit entry for ${row.taskTitle ?? row.projectName}`}
                                                onClick={() => onEdit(row)}
                                            >
                                                <Pencil />
                                            </Button>
                                        )}
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </div>

            {stale && (
                <div className="mt-2 flex items-center justify-center gap-2" role="status">
                    <span className="text-xs text-muted-foreground">Not up to date</span>
                    <Button variant="link" size="xs" onClick={onRetry}>
                        Try again
                    </Button>
                </div>
            )}
        </Shell>
    );
}
