import type { BrowserWindow, IpcMain } from 'electron';
import { listOrganizations } from '@/main/services/workspace';
import { withSession } from './with-session';
import { IPC_CHANNELS } from '@/contracts/channels';
import type { ListOrganizationsResult } from '@/contracts/organizations';

export function registerOrganizationHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle(IPC_CHANNELS.organizations.list, async (): Promise<ListOrganizationsResult> => {
        const result = await withSession(getWindow, listOrganizations);

        return result.ok
            ? { ok: true, organizations: result.value }
            : { ok: false, error: result.error };
    });
}
