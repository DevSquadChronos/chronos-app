import { TRACKING_STATUS } from '@/contracts/tracking';

export const TIMELINE_ROW_KIND = { TRACKED: 'tracked', GAP: 'gap' };

const SHORTEST_VISIBLE_GAP_MS = 60_000;

function isRunning(entry, tracking) {
    return (
        entry.endedAt === null &&
        tracking?.status === TRACKING_STATUS.RUNNING &&
        tracking.runningSince !== null &&
        entry.clientSessionId === tracking.sessionId
    );
}

function withCurrentSession(entries, tracking) {
    if (tracking?.status !== TRACKING_STATUS.RUNNING || tracking.runningSince === null) {
        return entries;
    }

    if (entries.some((entry) => isRunning(entry, tracking))) return entries;

    return [
        ...entries,
        {
            id: `live:${tracking.sessionId}`,
            startedAt: new Date(tracking.runningSince).toISOString(),
            endedAt: null,
            trackedSeconds: 0,
            project: { id: null, name: tracking.task.projectName },
            task: { id: tracking.task.id, title: tracking.task.title },
            clientSessionId: tracking.sessionId
        }
    ];
}

function closeStaleOpenEntries(ordered, tracking) {
    return ordered.map((entry, index) => {
        if (entry.endedAt !== null || isRunning(entry, tracking)) return entry;

        const startedAt = Date.parse(entry.startedAt);
        const next = ordered[index + 1];
        const endedAt = next
            ? Math.max(startedAt, Date.parse(next.startedAt))
            : startedAt + entry.trackedSeconds * 1000;

        return {
            ...entry,
            endedAt: new Date(endedAt).toISOString(),
            trackedSeconds: Math.round((endedAt - startedAt) / 1000)
        };
    });
}

function trackedRow(entry, dayStart, tracking, now) {
    const startedAt = Math.max(dayStart, Date.parse(entry.startedAt));
    const running = isRunning(entry, tracking);

    return {
        kind: TIMELINE_ROW_KIND.TRACKED,
        id: entry.id,
        startedAt: new Date(startedAt).toISOString(),
        endedAt: entry.endedAt,
        durationMs: running
            ? Math.max(0, now - tracking.runningSince)
            : entry.trackedSeconds * 1000,
        projectId: entry.project.id,
        projectName: entry.project.name,
        taskTitle: entry.task?.title ?? null,
        running
    };
}

function gapRow(fromMs, toMs) {
    return {
        kind: TIMELINE_ROW_KIND.GAP,
        id: `gap:${fromMs}`,
        startedAt: new Date(fromMs).toISOString(),
        endedAt: new Date(toMs).toISOString(),
        durationMs: toMs - fromMs
    };
}

export function buildTimelineRows(entries, { dayStart, now, tracking = null } = {}) {
    const ordered = closeStaleOpenEntries(
        [...withCurrentSession(entries, tracking)].sort(
            (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)
        ),
        tracking
    );
    const rows = [];

    let coveredUntil = dayStart;

    for (const entry of ordered) {
        const row = trackedRow(entry, dayStart, tracking, now);
        const startedAt = Date.parse(row.startedAt);

        if (startedAt - coveredUntil >= SHORTEST_VISIBLE_GAP_MS) {
            rows.push(gapRow(coveredUntil, startedAt));
        }

        rows.push(row);

        coveredUntil = Math.max(
            coveredUntil,
            row.endedAt === null ? Number.POSITIVE_INFINITY : Date.parse(row.endedAt)
        );
    }

    return rows;
}
