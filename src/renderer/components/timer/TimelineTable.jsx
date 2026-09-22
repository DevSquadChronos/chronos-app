import { Pencil, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow
} from '@/components/ui/table';
import { TIMELINE_ROW_KIND } from '@/lib/timeline';
import { cn, formatDurationShort } from '@/lib/utils';
import { LOAD_STATUS } from '@/lib/status';

const HEADING_ID = 'todays-timeline-heading';

const COLUMNS = ['Time Started', 'Time Ended', 'Total Time', 'Project', 'Task', 'Action'];

function clockTime(iso) {
    const date = new Date(iso);

    return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function Shell({ children }) {
    return (
        <Card aria-labelledby={HEADING_ID} className="gap-0 px-5 py-5" role="region">
            <h2 id={HEADING_ID} className="text-lg font-semibold">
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

export default function TimelineTable({ rows, status, stale = false, onRetry, onEdit }) {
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
                        <TableRow className="hover:bg-transparent">
                            {COLUMNS.map((column) => (
                                <TableHead
                                    key={column}
                                    scope="col"
                                    className="text-xs font-semibold text-muted-foreground"
                                >
                                    {column}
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
                                    <TableCell className="tabular-nums">
                                        {clockTime(row.startedAt)}
                                    </TableCell>
                                    <TableCell className="tabular-nums">
                                        {row.endedAt === null ? (
                                            <span className="text-muted-foreground">Running</span>
                                        ) : (
                                            clockTime(row.endedAt)
                                        )}
                                    </TableCell>
                                    <TableCell className="tabular-nums">
                                        {formatDurationShort(row.durationMs) || '0m'}
                                    </TableCell>
                                    <TableCell className="max-w-[16rem] truncate">
                                        {untracked ? 'Not Working' : row.projectName}
                                    </TableCell>
                                    <TableCell className="max-w-[20rem] truncate">
                                        {untracked ? 'Not Working' : (row.taskTitle ?? '—')}
                                    </TableCell>
                                    <TableCell>
                                        {!untracked && (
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
