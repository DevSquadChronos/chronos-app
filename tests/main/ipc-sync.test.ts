import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSyncStatus = vi.fn();
const checkConnectivity = vi.fn();

vi.mock('electron', () => ({}));

vi.mock('@/main/services/sync/status', () => ({
    getSyncStatus: (...args: unknown[]) => getSyncStatus(...args)
}));

vi.mock('@/main/services/sync/heartbeat', () => ({
    checkConnectivity: (...args: unknown[]) => checkConnectivity(...args)
}));

type Handler = () => Promise<unknown>;

async function register() {
    const { registerSyncHandlers } = await import('@/main/ipc/sync');
    const handlers: Record<string, Handler> = {};

    registerSyncHandlers({
        handle: (channel: string, handler: Handler) => (handlers[channel] = handler)
    } as never);

    return handlers;
}

describe('sync IPC (DTT-103)', () => {
    beforeEach(() => {
        vi.resetModules();
        getSyncStatus.mockReset();
        getSyncStatus.mockReturnValue({ controlQueue: 'idle', mediaQueue: 'idle', online: true });
        checkConnectivity.mockReset();
        checkConnectivity.mockResolvedValue(undefined);
    });

    it('registers the sync status channel', async () => {
        const handlers = await register();

        expect(handlers['sync:get-status']).toBeTypeOf('function');
    });

    it('sync:get-status returns the current status', async () => {
        const handlers = await register();
        const result = await handlers['sync:get-status']();

        expect(result).toEqual({ controlQueue: 'idle', mediaQueue: 'idle', online: true });
    });

    it('registers an on-demand connectivity recheck channel (DTT-179)', async () => {
        const handlers = await register();

        expect(handlers['sync:recheck']).toBeTypeOf('function');
    });

    it('sync:recheck runs the connectivity check immediately, off the heartbeat cadence (DTT-179)', async () => {
        const handlers = await register();

        await handlers['sync:recheck']();

        expect(checkConnectivity).toHaveBeenCalledTimes(1);
    });
});
