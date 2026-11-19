import type { WorkspaceTask } from '@/contracts/organizations';
import type { TrackingSnapshot } from '@/contracts/tracking';
import type { ProjectGroup } from '@/main/types/tray';

export const TASKS_PER_PROJECT_PREVIEW = 3;

export function groupTasksByProject(tasks: WorkspaceTask[]): ProjectGroup[] {
    const groups: ProjectGroup[] = [];
    const byProjectId = new Map<number, ProjectGroup>();

    for (const task of tasks) {
        if (task.calendarEventId) {
            continue;
        }

        let group = byProjectId.get(task.project.id);

        if (!group) {
            group = { id: task.project.id, name: task.project.name, tasks: [] };
            byProjectId.set(group.id, group);
            groups.push(group);
        }

        group.tasks.push(task);
    }

    return groups;
}

export function previewTasks(group: ProjectGroup, snapshot: TrackingSnapshot): WorkspaceTask[] {
    const trackedIndex = group.tasks.findIndex((task) => task.id === snapshot.task.id);

    if (trackedIndex < TASKS_PER_PROJECT_PREVIEW) {
        return group.tasks.slice(0, TASKS_PER_PROJECT_PREVIEW);
    }

    return [...group.tasks.slice(0, TASKS_PER_PROJECT_PREVIEW - 1), group.tasks[trackedIndex]];
}

export function splitProjectTasks(
    group: ProjectGroup,
    snapshot: TrackingSnapshot
): { visible: WorkspaceTask[]; overflow: WorkspaceTask[] } {
    const visible = previewTasks(group, snapshot);
    const visibleIds = new Set(visible.map((task) => task.id));

    return { visible, overflow: group.tasks.filter((task) => !visibleIds.has(task.id)) };
}
