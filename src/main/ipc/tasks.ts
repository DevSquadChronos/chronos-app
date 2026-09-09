import type { BrowserWindow, IpcMain } from 'electron';
import { listOrganizationTasks } from '../services/workspace';
import { clearSession, readSession } from '../services/storage';
import { emitSessionInvalidated } from './session-events';
import { TASKS_ERROR_CODE, type ListTasksResult } from '../../contracts/organizations';

const SLUG_SHAPE = /^[a-z0-9][a-z0-9-]*$/;
const SLUG_MAX_LENGTH = 64;

function isValidSlug(value: unknown): value is string {
    return (
        typeof value === 'string' &&
        value.length > 0 &&
        value.length <= SLUG_MAX_LENGTH &&
        SLUG_SHAPE.test(value)
    );
}

export function registerTaskHandlers(ipc: IpcMain, getWindow: () => BrowserWindow | null): void {
    ipc.handle('tasks:list', async (_event, payload: unknown): Promise<ListTasksResult> => {
        const raw = (payload ?? {}) as { organizationSlug?: unknown };

        if (typeof raw !== 'object' || !isValidSlug(raw.organizationSlug)) {
            return { ok: false, error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR } };
        }

        const session = readSession();

        if (!session) {
            return { ok: false, error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED } };
        }

        const result = await listOrganizationTasks(session.token, raw.organizationSlug);

        if (!result.ok) {
            if (result.error.code === TASKS_ERROR_CODE.SESSION_EXPIRED) {
                clearSession();
                emitSessionInvalidated(getWindow());
            }

            return { ok: false, error: result.error };
        }

        return { ok: true, tasks: result.value };
    });
}
