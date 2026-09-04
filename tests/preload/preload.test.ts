import { describe, expect, it, vi } from 'vitest';

const exposed: Record<string, unknown> = {};

vi.mock('electron', () => ({
    contextBridge: {
        exposeInMainWorld: vi.fn((key: string, api: unknown) => {
            exposed[key] = api;
        })
    },
    ipcRenderer: {
        invoke: vi.fn().mockResolvedValue({
            name: 'Chronos',
            version: '0.1.0',
            platform: 'darwin'
        })
    }
}));

describe('preload', () => {
    it('exposes window.api.getAppInfo wired to the app:info IPC channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('../../src/preload/preload.ts');

        const api = exposed.api as { getAppInfo: () => Promise<unknown> };
        const info = await api.getAppInfo();

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('app:info');
        expect(info).toEqual({
            name: 'Chronos',
            version: '0.1.0',
            platform: 'darwin'
        });
    });

    it('exposes window.api.organizations.list wired to the organizations:list channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('../../src/preload/preload.ts');

        const api = exposed.api as { organizations: { list: () => Promise<unknown> } };
        await api.organizations.list();

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('organizations:list');
    });

    it('exposes window.api.tasks.listAssigned wired to the tasks:list-assigned channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('../../src/preload/preload.ts');

        const api = exposed.api as { tasks: { listAssigned: (slug: string) => Promise<unknown> } };
        await api.tasks.listAssigned('atlas-labs');

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('tasks:list-assigned', {
            organizationSlug: 'atlas-labs'
        });
    });

    it('never exposes a generic channel passthrough', async () => {
        await import('../../src/preload/preload.ts');

        const api = exposed.api as Record<string, unknown>;

        expect(api.invoke).toBeUndefined();
        expect(api.send).toBeUndefined();
        expect(api.on).toBeUndefined();
        expect(api.ipcRenderer).toBeUndefined();
    });
});
