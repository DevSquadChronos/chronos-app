export const TIMELINE_ROW_KIND = { TRACKED: 'tracked', GAP: 'gap' };

function trackedRow(entry, dayStart, runningSince) {
    const startedAt = Math.max(dayStart, Date.parse(entry.startedAt));
    const running = entry.endedAt === null && runningSince !== null;

    return {
        kind: TIMELINE_ROW_KIND.TRACKED,
        id: entry.id,
        startedAt: new Date(startedAt).toISOString(),
        endedAt: entry.endedAt,
        durationMs: entry.trackedSeconds * 1000,
        projectId: entry.project.id,
        projectName: entry.project.name,
        taskTitle: entry.task?.title ?? null,
        running
    };
}

export function buildTimelineRows(entries, { dayStart, now, runningSince = null } = {}) {
    const ordered = [...entries].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));

    return ordered.map((entry) => {
        const row = trackedRow(entry, dayStart, runningSince);

        return row.running ? { ...row, durationMs: Math.max(0, now - runningSince) } : row;
    });
}
