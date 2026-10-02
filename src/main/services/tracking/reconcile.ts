import type { TimelineEntry } from '@/contracts/time-entries';
import type { RunningPeriod } from '@/main/types/models';
import { MATCH_TOLERANCE_MS } from '@/main/constants/reconcile';

interface FindRemovedPeriodsInput {
    eligible: RunningPeriod[];
    entries: TimelineEntry[];
    window: { from: string; to: string };
}

export function findRemovedPeriods({
    eligible,
    entries,
    window
}: FindRemovedPeriodsInput): RunningPeriod[] {
    const from = Date.parse(window.from);
    const to = Date.parse(window.to);
    const entryStarts = entries.map((entry) => Date.parse(entry.startedAt));

    return eligible.filter((period) => {
        const start = Date.parse(period.startedAt);

        if (period.endedAt === null || start < from || start >= to) return false;

        return !entryStarts.some((entryStart) => Math.abs(entryStart - start) < MATCH_TOLERANCE_MS);
    });
}
