import { beforeEach, describe, expect, it, vi } from 'vitest';

const getControlQueueState = vi.fn();
const getMediaQueueState = vi.fn();

vi.mock('../../src/main/services/sync/control-queue', () => ({
    getControlQueueState: (...args: unknown[]) => getControlQueueState(...args)
}));

vi.mock('../../src/main/services/sync/media-queue', () => ({
    getMediaQueueState: (...args: unknown[]) => getMediaQueueState(...args)
}));

async function loadStatus() {
    vi.resetModules();
    return import('../../src/main/services/sync/status');
}

describe('sync status', () => {
    beforeEach(() => {
        getControlQueueState.mockReset();
        getMediaQueueState.mockReset();
        getControlQueueState.mockReturnValue('idle');
        getMediaQueueState.mockReturnValue('idle');
    });

    it('reports offline false when both queues are idle', async () => {
        const status = await loadStatus();

        expect(status.getSyncStatus()).toEqual({
            controlQueue: 'idle',
            mediaQueue: 'idle',
            offline: false
        });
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
