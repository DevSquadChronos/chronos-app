import type { BrowserWindow, IpcMain } from 'electron';
import { listOrganizations } from '../services/workspace';
import { clearSession, readSession } from '../services/storage';
import { emitSessionInvalidated } from './session-events';
import type { OrganizationSummary } from '../types/models';
import type { TasksError } from '../constants/tasks-error';

type ListOrganizationsResponse =
    { ok: true; organizations: OrganizationSummary[] } | { ok: false; error: TasksError };

export function registerOrganizationHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle('organizations:list', async (): Promise<ListOrganizationsResponse> => {
        const session = readSession();

        if (!session) {
            return { ok: false, error: { code: 'session_expired' } };
        }

        const result = await listOrganizations(session.token);

        if (!result.ok) {
            if (result.error.code === 'session_expired') {
                clearSession();
                emitSessionInvalidated(getWindow());
            }

            return { ok: false, error: result.error };
        }

        return { ok: true, organizations: result.value };
    });
}
