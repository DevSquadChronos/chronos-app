import { beforeEach, describe, expect, it, vi } from 'vitest';

const getScreenRecordingStatus = vi.fn();
const openScreenRecordingSettings = vi.fn();

vi.mock('@/main/services/permissions/screen-recording', () => ({
    getScreenRecordingStatus: (...args: unknown[]) => getScreenRecordingStatus(...args),
    openScreenRecordingSettings: (...args: unknown[]) => openScreenRecordingSettings(...args)
}));

type Handler = (...args: unknown[]) => unknown;

async function register(): Promise<Record<string, Handler>> {
    const { registerPermissionHandlers } = await import('@/main/ipc/permissions');
    const handlers: Record<string, Handler> = {};

    registerPermissionHandlers({
        handle: (channel: string, handler: Handler) => (handlers[channel] = handler)
    } as never);

    return handlers;
}

describe('permission IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        getScreenRecordingStatus.mockReset();
        openScreenRecordingSettings.mockReset().mockResolvedValue(undefined);
    });

    it('registers only the screen recording channels', async () => {
        const handlers = await register();

        expect(Object.keys(handlers).sort()).toEqual([
            'permissions:get-screen-recording-status',
            'permissions:open-screen-recording-settings'
        ]);
    });

    it('returns the screen recording status from the permission service', async () => {
        getScreenRecordingStatus.mockReturnValue('denied');
        const handlers = await register();

        expect(handlers['permissions:get-screen-recording-status']()).toBe('denied');
        expect(getScreenRecordingStatus).toHaveBeenCalledTimes(1);
    });

    it('opens the screen recording settings and resolves with nothing', async () => {
        const handlers = await register();

        await expect(handlers['permissions:open-screen-recording-settings']()).resolves.toBe(
            undefined
        );
        expect(openScreenRecordingSettings).toHaveBeenCalledTimes(1);
    });

    it('passes a failure to open the settings back to the caller', async () => {
        openScreenRecordingSettings.mockRejectedValue(new Error('no shell'));
        const handlers = await register();

        await expect(handlers['permissions:open-screen-recording-settings']()).rejects.toThrow(
            'no shell'
        );
    });
});
