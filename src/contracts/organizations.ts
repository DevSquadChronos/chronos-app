import { BASE_ERROR_CODE, type BaseError } from './errors';

export interface OrganizationSummary {
    id: number;
    slug: string;
    name: string;
    role: string;
    isCurrent: boolean;
}

export const TASKS_ERROR_CODE = {
    ...BASE_ERROR_CODE,
    FORBIDDEN: 'forbidden'
} as const;

export type TasksErrorCode = (typeof TASKS_ERROR_CODE)[keyof typeof TASKS_ERROR_CODE];

export interface TasksError extends BaseError<TasksErrorCode> {}

export type ListOrganizationsResult =
    { ok: true; organizations: OrganizationSummary[] } | { ok: false; error: TasksError };

export interface WorkspaceTaskProject {
    id: number;
    name: string;
}

export interface WorkspaceTaskRequester {
    id: number;
    name: string;
    avatar: string | null;
}

export interface WorkspaceTask {
    id: number;
    title: string;
    project: WorkspaceTaskProject;
    trackedSecondsToday: number;
    lastTrackedAt: string | null;
    requestedBy: WorkspaceTaskRequester | null;
}

export type ListTasksResult =
    { ok: true; tasks: WorkspaceTask[] } | { ok: false; error: TasksError };

export interface TaskLocalOverlayEntry {
    taskId: number;
    lastTrackedAt: string | null;
    unsyncedTodaySeconds: number;
}
