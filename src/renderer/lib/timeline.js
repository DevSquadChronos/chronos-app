const PROJECT_COLOR_COUNT = 6;

function timelineRow(entry, dayStart, runningSince, now) {
    const startedAt = Math.max(dayStart, Date.parse(entry.startedAt));
    const running = entry.endedAt === null && runningSince !== null;

    return {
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

export function buildTimelineRows(entries, { dayStart, now, runningSince = null } = {}) {
    return entries
        .map((entry) => timelineRow(entry, dayStart, runningSince, now))
        .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

export function projectColor(projectId) {
    return `var(--series-${(projectId % PROJECT_COLOR_COUNT) + 1})`;
}
