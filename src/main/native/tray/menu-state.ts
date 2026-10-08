import type { BrowserWindow } from 'electron';
import { TRAY_STATUS } from '@/contracts/tray';
import type { TrayMenuState, TrayProject, TraySession } from '@/contracts/tray';
import type { TrackingSnapshot } from '@/contracts/tracking';
import type { WorkspaceTask } from '@/contracts/organizations';
import { getLastTrackedAtByTaskId } from '@/main/services/recent-tracked-tasks';
import { seedDailyMs, totalElapsedMs } from '@/main/services/tracking/daily-elapsed';
import { groupTasksByProject } from './groups';
import { buildRecentTasks } from './recent';
import { loadTasks } from './tasks';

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

function toProjects(tasks: WorkspaceTask[], snapshot: TrackingSnapshot): TrayProject[] {
    return groupTasksByProject(tasks).map((group) => ({
        id: group.id,
        name: group.name,
        tasks: group.tasks.map((task) => ({
            id: task.id,
            title: task.title,
            tracked: task.id === snapshot.task.id
        }))
    }));
}

function localRecency(): Map<number, string> {
    try {
        return getLastTrackedAtByTaskId();
    } catch {
        return new Map();
    }
}

export async function buildTrayMenuState(
    snapshot: TrackingSnapshot | null,
    getWindow: () => BrowserWindow | null,
    signedIn: boolean
): Promise<TrayMenuState> {
    if (!snapshot) {
        return {
            signedIn,
            status: TRAY_STATUS.IDLE,
            organizationSlug: null,
            session: null,
            tasksUnavailable: false,
            recent: [],
            projects: []
        };
    }

    const result = await loadTasks(getWindow, snapshot.organizationSlug);
    const base = {
        signedIn,
        status: snapshot.status,
        organizationSlug: snapshot.organizationSlug,
        session: toSession(snapshot)
    };

    if (!result.ok) {
        console.error('[tray] task list failed', result.error.code);
        return { ...base, tasksUnavailable: true, recent: [], projects: [] };
    }

    seedDailyMs(result.value, snapshot);

    return {
        ...base,
        tasksUnavailable: false,
        recent: buildRecentTasks(
            result.value,
            snapshot,
            localRecency(),
            Math.floor(totalElapsedMs(snapshot) / 1000)
        ),
        projects: toProjects(result.value, snapshot)
    };
}
