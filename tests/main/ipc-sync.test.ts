import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSyncStatus = vi.fn();

vi.mock('electron', () => ({}));

vi.mock('../../src/main/services/sync/status', () => ({
    getSyncStatus: (...args: unknown[]) => getSyncStatus(...args)
}));

type Handler = () => Promise<unknown>;

async function register() {
    const { registerSyncHandlers } = await import('../../src/main/ipc/sync');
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
        getSyncStatus.mockReturnValue({ controlQueue: 'idle', mediaQueue: 'idle', offline: false });
    });

    it('registers the sync status channel', async () => {
        const handlers = await register();

        expect(handlers['sync:get-status']).toBeTypeOf('function');
    });

    it('sync:get-status returns the current status', async () => {
        const handlers = await register();
        const result = await handlers['sync:get-status']();

        expect(result).toEqual({ controlQueue: 'idle', mediaQueue: 'idle', offline: false });
    });
});
