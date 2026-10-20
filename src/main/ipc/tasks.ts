import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { isKnownOrganization, listOrganizationTasks } from '@/main/services/workspace';
import { setTaskPinned } from '@/main/services/task-pins';
import { createPinnedTask } from '@/main/services/new-task';
import { getLastTrackedAtByTaskId } from '@/main/services/recent-tracked-tasks';
import { listClosedUnsyncedToday } from '@/main/services/tracking';
import { readRecentDayTotals } from '@/main/services/recent-day-totals';
import { readSession } from '@/main/services/storage';
import { withSession } from './with-session';
import {
    TASK_CREATE_ERROR_CODE,
    TASK_PIN_ERROR_CODE,
    TASKS_ERROR_CODE,
    type CreateTaskResult,
    type ListTasksResult,
    type RecentDayTotal,
    type SetTaskPinnedResult,
    type TaskLocalOverlayEntry,
    type WorkspaceTask
} from '@/contracts/organizations';

function withRecency(tasks: WorkspaceTask[]): WorkspaceTask[] {
    let lastTrackedAtByTaskId: Map<number, string>;

    try {
        lastTrackedAtByTaskId = getLastTrackedAtByTaskId();
    } catch {
        lastTrackedAtByTaskId = new Map();
    }

    return tasks.map((task) => ({
        ...task,
        lastTrackedAt: lastTrackedAtByTaskId.get(task.id) ?? null
    }));
}

function localOverlay(organizationSlug: string): TaskLocalOverlayEntry[] {
    const entries = new Map<number, TaskLocalOverlayEntry>();

    try {
        for (const [taskId, lastTrackedAt] of getLastTrackedAtByTaskId()) {
            entries.set(taskId, { taskId, lastTrackedAt, unsyncedTodaySeconds: 0 });
        }
    } catch {}

    const stored = readSession();

    if (stored) {
        try {
            for (const session of listClosedUnsyncedToday(stored.userId, organizationSlug)) {
                const entry = entries.get(session.taskId) ?? {
                    taskId: session.taskId,
                    lastTrackedAt: null,
                    unsyncedTodaySeconds: 0
                };

                entry.unsyncedTodaySeconds += Math.round(session.durationMs / 1000);
                entries.set(session.taskId, entry);
            }
        } catch {}
    }

    return [...entries.values()];
}

const organizationSlugSchema = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-]*$/);

const listTasksPayloadSchema = z.object({
    organizationSlug: organizationSlugSchema
});

const createTaskPayloadSchema = z
    .object({
        organizationSlug: organizationSlugSchema,
        title: z.string().trim().min(1).max(255),
        projectId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
        description: z.string().max(1000).optional(),
        assignToMe: z.boolean()
    })
    .strict();

const setPinnedPayloadSchema = z
    .object({
        organizationSlug: organizationSlugSchema,
        taskId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
        pinned: z.boolean()
    })
    .strict();

export function registerTaskHandlers(ipc: IpcMain, getWindow: () => BrowserWindow | null): void {
    ipc.handle('tasks:list', async (_event, payload: unknown): Promise<ListTasksResult> => {
        const parsed = listTasksPayloadSchema.safeParse(payload);

        if (!parsed.success) {
            return { ok: false, error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR } };
        }

        const { organizationSlug } = parsed.data;
        const result = await withSession(getWindow, (token) =>
            listOrganizationTasks(token, organizationSlug)
        );

        return result.ok
            ? { ok: true, tasks: withRecency(result.value) }
            : { ok: false, error: result.error };
    });

    ipc.handle(
        'tasks:local-overlay',
        async (_event, payload: unknown): Promise<TaskLocalOverlayEntry[]> => {
            const parsed = listTasksPayloadSchema.safeParse(payload);

            return parsed.success ? localOverlay(parsed.data.organizationSlug) : [];
        }
    );

    ipc.handle(
        'tasks:recent-day-totals',
        async (_event, payload: unknown): Promise<RecentDayTotal[]> => {
            const parsed = listTasksPayloadSchema.safeParse(payload);

            if (!parsed.success) return [];

            const { organizationSlug } = parsed.data;
            const result = await withSession(getWindow, (token) =>
                readRecentDayTotals(token, organizationSlug)
            );

            return result.ok ? result.value : [];
        }
    );
    ipc.handle(
        'tasks:set-pinned',
        async (_event, payload: unknown): Promise<SetTaskPinnedResult> => {
            const parsed = setPinnedPayloadSchema.safeParse(payload);

            if (!parsed.success) {
                return { ok: false, error: { code: TASK_PIN_ERROR_CODE.UNKNOWN_ERROR } };
            }

            const { organizationSlug, taskId, pinned } = parsed.data;

            if (!isKnownOrganization(organizationSlug)) {
                return { ok: false, error: { code: TASK_PIN_ERROR_CODE.FORBIDDEN } };
            }

            try {
                const result = await withSession(getWindow, (token) =>
                    setTaskPinned(token, organizationSlug, taskId, pinned)
                );

                return result.ok
                    ? { ok: true, ...result.value }
                    : { ok: false, error: result.error };
            } catch (error) {
                console.error('[tasks:set-pinned]', 'failed', error);
                return { ok: false, error: { code: TASK_PIN_ERROR_CODE.UNKNOWN_ERROR } };
            }
        }
    );
    ipc.handle('tasks:create', async (_event, payload: unknown): Promise<CreateTaskResult> => {
        const parsed = createTaskPayloadSchema.safeParse(payload);

        if (!parsed.success) {
            return { ok: false, error: { code: TASK_CREATE_ERROR_CODE.UNKNOWN_ERROR } };
        }

        const { organizationSlug, title, projectId, assignToMe } = parsed.data;
        const description = parsed.data.description?.trim();

        if (!isKnownOrganization(organizationSlug)) {
            return { ok: false, error: { code: TASK_CREATE_ERROR_CODE.FORBIDDEN } };
        }

        try {
            const result = await withSession(getWindow, (token) =>
                createPinnedTask(token, organizationSlug, {
                    title,
                    projectId,
                    ...(description ? { description } : {}),
                    assignToMe
                })
            );

            return result.ok
                ? { ok: true, task: result.value }
                : { ok: false, error: result.error };
        } catch (error) {
            console.error('[tasks:create]', 'failed', error);
            return { ok: false, error: { code: TASK_CREATE_ERROR_CODE.UNKNOWN_ERROR } };
        }
    });
}
