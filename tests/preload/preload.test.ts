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
});
