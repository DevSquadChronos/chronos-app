import type { BrowserWindow, IpcMain } from 'electron';
import { listAssignedTasks } from '../services/workspace';
import { clearSession, readSession } from '../services/storage';
import { emitSessionInvalidated } from './session-events';
import type { AssignedTask } from '../types/models';
import type { TasksError } from '../constants/tasks-error';

const SLUG_SHAPE = /^[a-z0-9][a-z0-9-]*$/;
const SLUG_MAX_LENGTH = 64;

type ListAssignedTasksResponse =
    { ok: true; tasks: AssignedTask[] } | { ok: false; error: TasksError };

function isValidSlug(value: unknown): value is string {
    return (
        typeof value === 'string' &&
        value.length > 0 &&
        value.length <= SLUG_MAX_LENGTH &&
        SLUG_SHAPE.test(value)
    );
}

export function registerTaskHandlers(ipc: IpcMain, getWindow: () => BrowserWindow | null): void {
    ipc.handle(
        'tasks:list-assigned',
        async (_event, payload: unknown): Promise<ListAssignedTasksResponse> => {
            const raw = (payload ?? {}) as { organizationSlug?: unknown };

            if (typeof raw !== 'object' || !isValidSlug(raw.organizationSlug)) {
                return { ok: false, error: { code: 'unknown_error' } };
            }

            const session = readSession();

            if (!session) {
                return { ok: false, error: { code: 'session_expired' } };
            }

            const result = await listAssignedTasks(session.token, raw.organizationSlug);

            if (!result.ok) {
                if (result.error.code === 'session_expired') {
                    clearSession();
                    emitSessionInvalidated(getWindow());
                }

                return { ok: false, error: result.error };
            }

            return { ok: true, tasks: result.value };
        }
    );
}
