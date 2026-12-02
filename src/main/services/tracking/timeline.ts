import type { TimelineEntry } from '@/contracts/time-entries';
import type { TrackingSession } from '@/main/types/models';

type LocalSession = Pick<
    TrackingSession,
    'clientSessionId' | 'taskId' | 'taskTitle' | 'projectName' | 'periods'
>;

interface LocalTimelineInput {
    closed: LocalSession[];
    live: LocalSession | null;
    dayStart?: number;
}

interface MergeTimelineInput {
    server: TimelineEntry[];
    local: TimelineEntry[];
}

interface MergedTimeline {
    entries: TimelineEntry[];
    recordedSessionIds: string[];
}

function matchKey(taskId: number, startedAt: string): string {
    return `${taskId}:${Date.parse(startedAt)}`;
}

export function localTimelineEntries({
    closed,
    live,
    dayStart = Number.NEGATIVE_INFINITY
}: LocalTimelineInput): TimelineEntry[] {
    const entries: TimelineEntry[] = [];
    let syntheticId = -1;

    const sessions = [
        ...closed.map((session) => ({
            session,
            periods: session.periods.filter((period) => period.endedAt !== null)
        })),
        ...(live
            ? [
                  {
                      session: live,
                      periods: live.periods.filter(
                          (period) =>
                              period.endedAt === null || Date.parse(period.endedAt) > dayStart
                      )
                  }
              ]
            : [])
    ];

    for (const { session, periods } of sessions) {
        for (const period of periods) {
            entries.push({
                id: syntheticId--,
                startedAt: period.startedAt,
                endedAt: period.endedAt,
                trackedSeconds:
                    period.endedAt === null
                        ? 0
                        : Math.round(
                              (Date.parse(period.endedAt) - Date.parse(period.startedAt)) / 1000
                          ),
                source: '',
                project: { id: null, name: session.projectName },
                task: { id: session.taskId, title: session.taskTitle },
                clientSessionId: session.clientSessionId
            });
        }
    }

    return entries;
}

function closeStaleOpenEntries(entries: TimelineEntry[]): TimelineEntry[] {
    return entries.map((entry, index) => {
        if (entry.endedAt !== null || entry.clientSessionId !== null) {
            return entry;
        }

        const startedAtMs = Date.parse(entry.startedAt);
        const next = entries[index + 1];
        const endedAtMs = next
            ? Math.max(startedAtMs, Date.parse(next.startedAt))
            : startedAtMs + entry.trackedSeconds * 1000;

        return {
            ...entry,
            endedAt: new Date(endedAtMs).toISOString(),
            trackedSeconds: Math.round((endedAtMs - startedAtMs) / 1000)
        };
    });
}

function supersededByRecorded(row: TimelineEntry, server: TimelineEntry[]): boolean {
    if (row.endedAt === null || !row.task) {
        return false;
    }

    const startedAtMs = Date.parse(row.startedAt);
    const endedAtMs = Date.parse(row.endedAt);

    return server.some(
        (entry) =>
            entry.task?.id === row.task?.id &&
            entry.endedAt !== null &&
            Date.parse(entry.startedAt) < endedAtMs &&
            startedAtMs < Date.parse(entry.endedAt)
    );
}

export function mergeTimelineEntries({ server, local }: MergeTimelineInput): MergedTimeline {
    const serverByKey = new Map(
        server.flatMap((entry) =>
            entry.task ? [[matchKey(entry.task.id, entry.startedAt), entry] as const] : []
        )
    );
    const matchedServerIds = new Set<number>();
    const sessionIds = new Set<string>();
    const unrecordedSessionIds = new Set<string>();
    const merged: TimelineEntry[] = [];
    const runningSessionIds = new Set(
        local.filter((row) => row.endedAt === null).map((row) => row.clientSessionId as string)
    );
    const settledSessionIds = new Set(
        local.flatMap((row) => {
            const match = row.task
                ? serverByKey.get(matchKey(row.task.id, row.startedAt))
                : undefined;
            const sessionId = row.clientSessionId as string;

            return match?.endedAt != null && !runningSessionIds.has(sessionId) ? [sessionId] : [];
        })
    );

    for (const row of local) {
        const sessionId = row.clientSessionId as string;
        const match = row.task ? serverByKey.get(matchKey(row.task.id, row.startedAt)) : undefined;
        const live = row.endedAt === null;

        sessionIds.add(sessionId);

        if (!match && (settledSessionIds.has(sessionId) || supersededByRecorded(row, server))) {
            continue;
        }

        if (live || !match || match.endedAt === null) {
            unrecordedSessionIds.add(sessionId);
        }

        if (!match) {
            merged.push(row);
            continue;
        }

        matchedServerIds.add(match.id);

        if (live || match.endedAt === null) {
            merged.push({ ...row, id: match.id, project: match.project });
            continue;
        }

        merged.push(match);
    }

    for (const entry of server) {
        if (!matchedServerIds.has(entry.id)) {
            merged.push(entry);
        }
    }

    const ordered = merged.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));

    return {
        entries: closeStaleOpenEntries(ordered),
        recordedSessionIds: [...sessionIds].filter((id) => !unrecordedSessionIds.has(id))
    };
}
