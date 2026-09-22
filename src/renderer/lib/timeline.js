export const TIMELINE_ROW_KIND = { TRACKED: 'tracked', GAP: 'gap' };

const SHORTEST_VISIBLE_GAP_MS = 60_000;

function trackedRow(entry, dayStart, runningSince, now) {
    const startedAt = Math.max(dayStart, Date.parse(entry.startedAt));
    const running = entry.endedAt === null && runningSince !== null;

    return {
        kind: TIMELINE_ROW_KIND.TRACKED,
        id: entry.id,
        startedAt: new Date(startedAt).toISOString(),
        endedAt: entry.endedAt,
        durationMs: running ? Math.max(0, now - runningSince) : entry.trackedSeconds * 1000,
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

export function buildTimelineRows(entries, { dayStart, now, runningSince = null } = {}) {
    const ordered = [...entries].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
    const rows = [];

    let coveredUntil = dayStart;

    for (const entry of ordered) {
        const row = trackedRow(entry, dayStart, runningSince, now);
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
