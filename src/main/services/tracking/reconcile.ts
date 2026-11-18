import type { TimelineEntry } from '@/contracts/time-entries';
import type { AcceptedPeriod, RunningPeriod } from '@/main/types/models';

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

        if (period.endedAt === null || start < from || start >= to) {
            return false;
        }

        return !entryIds.has(period.timeEntryId);
    });
}

interface FindPeriodAdjustmentsInput {
    periods: RunningPeriod[];
    accepted: AcceptedPeriod[];
    entries: TimelineEntry[];
}

export function findPeriodAdjustments({
    periods,
    accepted,
    entries
}: FindPeriodAdjustmentsInput): Map<string, number> {
    const expectedSeconds = new Map<string, number>();
    let cumulativeMs = 0;
    let previousSeconds = 0;

    for (const period of periods) {
        if (period.endedAt !== null) {
            cumulativeMs += Math.round(Date.parse(period.endedAt) - Date.parse(period.startedAt));
        }

        const seconds = Math.round(cumulativeMs / 1000);

        expectedSeconds.set(period.startedAt, seconds - previousSeconds);
        previousSeconds = seconds;
    }

    const trackedSeconds = new Map(entries.map((entry) => [entry.id, entry.trackedSeconds]));
    const adjustments = new Map<string, number>();

    for (const period of accepted) {
        const expected = expectedSeconds.get(period.startedAt);
        const tracked = trackedSeconds.get(period.timeEntryId);

        if (expected === undefined || tracked === undefined || expected === tracked) {
            continue;
        }

        adjustments.set(period.startedAt, (expected - tracked) * 1000);
    }

    return adjustments;
}

interface MatchPeriodEntriesInput {
    periods: RunningPeriod[];
    entries: TimelineEntry[];
    taskId: number;
}

export function matchPeriodEntries({
    periods,
    entries,
    taskId
}: MatchPeriodEntriesInput): { startedAt: string; timeEntryId: number }[] {
    const entryIdByStart = new Map(
        entries
            .filter((entry) => entry.task?.id === taskId)
            .map((entry) => [Date.parse(entry.startedAt), entry.id])
    );

    return periods.flatMap((period) => {
        const timeEntryId =
            period.endedAt === null ? undefined : entryIdByStart.get(Date.parse(period.startedAt));

        return timeEntryId === undefined ? [] : [{ startedAt: period.startedAt, timeEntryId }];
    });
}
