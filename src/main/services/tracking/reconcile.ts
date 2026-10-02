import type { TimelineEntry } from '@/contracts/time-entries';
import type { AcceptedPeriod } from '@/main/types/models';

interface FindRemovedPeriodsInput {
    eligible: AcceptedPeriod[];
    entries: TimelineEntry[];
    window: { from: string; to: string };
}

export function findRemovedPeriods({
    eligible,
    entries,
    window
}: FindRemovedPeriodsInput): AcceptedPeriod[] {
    const from = Date.parse(window.from);
    const to = Date.parse(window.to);
    const entryIds = new Set(entries.map((entry) => entry.id));

    return eligible.filter((period) => {
        const start = Date.parse(period.startedAt);

        if (period.endedAt === null || start < from || start >= to) return false;

        return !entryIds.has(period.timeEntryId);
    });
}
