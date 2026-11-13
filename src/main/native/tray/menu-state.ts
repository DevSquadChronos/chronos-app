import type { BrowserWindow } from 'electron';
import { TRAY_STATUS } from '@/contracts/tray';
import type { TrayMenuState, TraySession, TrayTask } from '@/contracts/tray';
import type { TrackingSnapshot } from '@/contracts/tracking';
import type { WorkspaceTask } from '@/contracts/organizations';
import { getLastTrackedAtByTaskId } from '@/main/services/recent-tracked-tasks';
import { getActiveOrganizationSlug } from '@/main/services/active-organization';
import { getDailyBaselineMs, seedDailyMs } from '@/main/services/tracking/daily-elapsed';
import { startOfDay } from '@/helpers/periods';
import { taskLabel } from '@/helpers/task-label';
import { buildTaskSections } from './recent';
import { loadTasks } from './tasks';
import { TrustedDate } from '@/main/services/clock';

function toSession(snapshot: TrackingSnapshot): TraySession {
    return {
        taskId: snapshot.task.id,
        taskTitle: snapshot.task.title,
        projectName: snapshot.task.projectName,
        durationMs: snapshot.durationMs,
        runningSince: snapshot.runningSince,
        dailyBaselineMs: snapshot.dailyBaselineMs
    };
}

function toTrayTask(task: WorkspaceTask): TrayTask {
    return { id: task.id, title: taskLabel(task), projectName: task.project.name };
}

function localRecency(): Map<number, string> {
    try {
        return getLastTrackedAtByTaskId();
    } catch {
        return new Map();
    }
}

function findLastTask(tasks: TrayTask[], lastTrackedAt: Map<number, string>): TrayTask | null {
    let last: TrayTask | null = null;
    let lastAt = '';

    for (const task of tasks) {
        const at = lastTrackedAt.get(task.id) ?? '';

        if (at > lastAt) {
            last = task;
            lastAt = at;
        }
    }

    return last;
}

export async function buildTrayMenuState(
    snapshot: TrackingSnapshot | null,
    getWindow: () => BrowserWindow | null,
    signedIn: boolean
): Promise<TrayMenuState> {
    const organizationSlug = snapshot?.organizationSlug ?? getActiveOrganizationSlug();
    const sessionMs = snapshot?.durationMs ?? 0;
    const base = {
        signedIn,
        status: snapshot?.status ?? TRAY_STATUS.IDLE,
        organizationSlug,
        session: snapshot ? toSession(snapshot) : null
    };
    const empty = { lastTask: null, workedTodayMs: sessionMs, today: [], recent: [], tasks: [] };

    if (!organizationSlug) return { ...base, ...empty, tasksUnavailable: false };

    const result = await loadTasks(getWindow, organizationSlug);

    if (!result.ok) {
        console.error('[tray] task list failed', result.error.code);
        return { ...base, ...empty, tasksUnavailable: true };
    }

    seedDailyMs(result.value, snapshot);

    const tasks = result.value.map(toTrayTask);
    const lastTrackedAt = localRecency();
    const sections = buildTaskSections(
        tasks,
        snapshot?.task ?? null,
        lastTrackedAt,
        getDailyBaselineMs,
        startOfDay(new TrustedDate()).toISOString()
    );

    return {
        ...base,
        lastTask: findLastTask(tasks, lastTrackedAt),
        workedTodayMs: sections.today.reduce((total, row) => total + row.todayMs, sessionMs),
        tasksUnavailable: false,
        ...sections,
        tasks
    };
}
