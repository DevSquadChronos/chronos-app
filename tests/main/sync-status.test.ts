import { beforeEach, describe, expect, it, vi } from 'vitest';

const getControlQueueState = vi.fn();
const getMediaQueueState = vi.fn();
const isOnline = vi.fn();

vi.mock('../../src/main/services/sync/control-queue', () => ({
    getControlQueueState: (...args: unknown[]) => getControlQueueState(...args)
}));

vi.mock('../../src/main/services/sync/media-queue', () => ({
    getMediaQueueState: (...args: unknown[]) => getMediaQueueState(...args)
}));

vi.mock('../../src/main/services/sync/heartbeat', () => ({
    isOnline: (...args: unknown[]) => isOnline(...args)
}));

async function loadStatus() {
    vi.resetModules();
    return import('../../src/main/services/sync/status');
}

describe('sync status', () => {
    beforeEach(() => {
        getControlQueueState.mockReset();
        getMediaQueueState.mockReset();
        isOnline.mockReset();
        getControlQueueState.mockReturnValue('idle');
        getMediaQueueState.mockReturnValue('idle');
        isOnline.mockReturnValue(true);
    });

    it('reports offline false when both queues are idle and online', async () => {
        const status = await loadStatus();

        expect(status.getSyncStatus()).toEqual({
            controlQueue: 'idle',
            mediaQueue: 'idle',
            online: true,
            offline: false
        });
    });

    it('reports offline true when the connectivity check has failed, even with nothing pending', async () => {
        isOnline.mockReturnValue(false);

        const status = await loadStatus();

        expect(status.getSyncStatus().offline).toBe(true);
    });

    it('reports offline true when the control queue is retrying', async () => {
        getControlQueueState.mockReturnValue('pending');

        const status = await loadStatus();

        expect(status.getSyncStatus().offline).toBe(true);
    });

    it('reports offline true when the media queue is retrying', async () => {
        getMediaQueueState.mockReturnValue('pending');

        const status = await loadStatus();

        expect(status.getSyncStatus().offline).toBe(true);
    });

    it('does not count a paused queue as offline (that is a separate reauth state)', async () => {
        getControlQueueState.mockReturnValue('paused');
        getMediaQueueState.mockReturnValue('paused');

        const status = await loadStatus();

        expect(status.getSyncStatus().offline).toBe(false);
    });
});
