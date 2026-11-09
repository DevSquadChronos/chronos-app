import { BASE_ERROR_CODE, type BaseError } from './errors';
import type { Timebox } from './timebox';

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

export const SET_ACTIVE_ORGANIZATION_ERROR_CODE = {
    INVALID_ORGANIZATION: 'invalid_organization',
    SESSION_EXPIRED: BASE_ERROR_CODE.SESSION_EXPIRED
} as const;

export type SetActiveOrganizationErrorCode =
    (typeof SET_ACTIVE_ORGANIZATION_ERROR_CODE)[keyof typeof SET_ACTIVE_ORGANIZATION_ERROR_CODE];

export type SetActiveOrganizationResult =
    { ok: true } | { ok: false; error: BaseError<SetActiveOrganizationErrorCode> };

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
    jiraKey: string | null;
    project: WorkspaceTaskProject;
    trackedSecondsToday: number;
    lastTrackedAt: string | null;
    requestedBy: WorkspaceTaskRequester | null;
    pinnedToday: boolean;
    calendarEventId: string | null;
    trackedSecondsAllTime: number;
    timebox: Timebox | null;
}

export type ListTasksResult =
    { ok: true; tasks: WorkspaceTask[] } | { ok: false; error: TasksError };

export const TASK_PIN_ERROR_CODE = {
    ...TASKS_ERROR_CODE,
    NOT_FOUND: 'not_found'
} as const;

export type TaskPinErrorCode = (typeof TASK_PIN_ERROR_CODE)[keyof typeof TASK_PIN_ERROR_CODE];

export interface TaskPinError extends BaseError<TaskPinErrorCode> {}

export type SetTaskPinnedResult =
    { ok: true; taskId: number; pinnedToday: boolean } | { ok: false; error: TaskPinError };

export interface ProjectSummary {
    id: number;
    name: string;
}

export type ListProjectsResult =
    { ok: true; projects: ProjectSummary[] } | { ok: false; error: TasksError };

export interface NewTaskDraft {
    title: string;
    projectId: number;
    description?: string;
}

export const TASK_CREATE_ERROR_CODE = {
    ...TASKS_ERROR_CODE,
    VALIDATION_FAILED: 'validation_failed'
} as const;

export type TaskCreateErrorCode =
    (typeof TASK_CREATE_ERROR_CODE)[keyof typeof TASK_CREATE_ERROR_CODE];

export interface TaskCreateFieldErrors {
    title?: string;
    projectId?: string;
    description?: string;
}

export interface TaskCreateError extends BaseError<TaskCreateErrorCode> {
    fields?: TaskCreateFieldErrors;
}

export type CreateTaskResult =
    { ok: true; task: WorkspaceTask } | { ok: false; error: TaskCreateError };

export interface TaskLocalOverlayEntry {
    taskId: number;
    lastTrackedAt: string | null;
    unsyncedTodaySeconds: number;
}

export interface RecentDayTotal {
    taskId: number;
    day: string;
    trackedSeconds: number;
}
