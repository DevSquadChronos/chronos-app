import type { RecentDayTotal, TasksError } from '@/contracts/organizations';
import type { Outcome } from '@/main/types/global';
import { startOfDay } from '@/helpers/periods';
import { localDayKey } from '@/helpers/relative-day';
import { listRecentTaskRecords } from './recent-tracked-tasks';
import { readTimeEntries } from './time-entries';
import { TrustedDate } from '@/main/services/clock';

const MAX_DAYS_BACK = 44;

export async function readRecentDayTotals(
    token: string,
    organizationSlug: string,
    now: Date = new TrustedDate()
): Promise<Outcome<RecentDayTotal[], TasksError>> {
    const today = startOfDay(now);
    const earliest = new Date(today);
    earliest.setDate(earliest.getDate() - MAX_DAYS_BACK);

    const pastRecords = listRecentTaskRecords().filter((record) => {
        const day = startOfDay(new Date(record.lastTrackedAt));

        return day < today && day >= earliest;
    });

    if (pastRecords.length === 0) return { ok: true, value: [] };

    const from = pastRecords.reduce((oldest, record) => {
        const day = startOfDay(new Date(record.lastTrackedAt));

        return day < oldest ? day : oldest;
    }, today);

    const result = await readTimeEntries(token, organizationSlug, {
        from: from.toISOString(),
        to: today.toISOString()
    });

    if (!result.ok) return result;

    const totals = pastRecords.flatMap((record) => {
        const day = localDayKey(record.lastTrackedAt);
        const entries = result.value.filter(
            (entry) => entry.task?.id === record.taskId && localDayKey(entry.startedAt) === day
        );

        if (entries.length === 0) return [];

        return [
            {
                taskId: record.taskId,
                day,
                trackedSeconds: entries.reduce((sum, entry) => sum + entry.trackedSeconds, 0)
            }
        ];
    });

    return { ok: true, value: totals };
}
