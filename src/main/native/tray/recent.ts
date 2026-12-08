import type { TrayTask, TrayTaskRow } from '@/contracts/tray';

export const RECENT_TASKS_LIMIT = 3;

function byRecency(a: TrayTaskRow, b: TrayTaskRow): number {
    return (b.lastTrackedAt ?? '').localeCompare(a.lastTrackedAt ?? '');
}

export function buildTaskSections(
    tasks: TrayTask[],
    active: TrayTask | null,
    lastTrackedAt: Map<number, string>,
    todayMsOf: (taskId: number) => number,
    startOfToday: string
): { today: TrayTaskRow[]; recent: TrayTaskRow[] } {
    const listed =
        active && !tasks.some((task) => task.id === active.id) ? [active, ...tasks] : tasks;
    const rows = listed.map((task): TrayTaskRow => ({
        id: task.id,
        title: task.title,
        projectName: task.projectName,
        todayMs: todayMsOf(task.id),
        lastTrackedAt: lastTrackedAt.get(task.id) ?? null,
        active: task.id === active?.id
    }));

    const today = rows
        .filter((row) => row.active || row.todayMs > 0)
        .sort(
            (a, b) =>
                Number(b.active) - Number(a.active) ||
                byRecency(a, b) ||
                b.todayMs - a.todayMs ||
                a.id - b.id
        );
    const recent = rows
        .filter(
            (row) =>
                !today.includes(row) &&
                row.lastTrackedAt !== null &&
                row.lastTrackedAt < startOfToday
        )
        .sort(byRecency)
        .slice(0, RECENT_TASKS_LIMIT);

    return { today, recent };
}
