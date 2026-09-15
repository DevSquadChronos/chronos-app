import type { BrowserWindow, IpcMain } from 'electron';
import { listOrganizations } from '../services/workspace';
import { clearSession, readSession } from '../services/storage';
import { emitSessionInvalidated } from './session-events';
import { TASKS_ERROR_CODE, type ListOrganizationsResult } from '../../contracts/organizations';

export function registerOrganizationHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle('organizations:list', async (): Promise<ListOrganizationsResult> => {
        const session = readSession();

        if (!session) {
            return { ok: false, error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED } };
        }

        const result = await listOrganizations(session.token);

        if (!result.ok) {
            if (result.error.code === TASKS_ERROR_CODE.SESSION_EXPIRED) {
                clearSession();
                emitSessionInvalidated(getWindow());
            }

            return { ok: false, error: result.error };
        }

        return { ok: true, organizations: result.value };
    });
}
