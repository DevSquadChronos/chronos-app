import { describe, expect, it, vi } from 'vitest';

async function loadQueue(hasPending = false) {
    vi.resetModules();

    const queue = await import('../../src/main/services/sync/media-queue');

    queue.setMediaQueuePendingProvider(() => hasPending);

    return queue;
}

describe('media queue', () => {
    it('reports idle with nothing pending', async () => {
        const queue = await loadQueue(false);

        expect(queue.getMediaQueueState()).toBe('idle');
    });

    it('reports pending when there is queued work', async () => {
        const queue = await loadQueue(true);

        expect(queue.getMediaQueueState()).toBe('pending');
    });

    it('reports idle before a provider is registered', async () => {
        vi.resetModules();

        const queue = await import('../../src/main/services/sync/media-queue');

        expect(queue.getMediaQueueState()).toBe('idle');
    });

    it('reports paused regardless of queued work once paused', async () => {
        const queue = await loadQueue(true);

        queue.pauseAccountSync();

        expect(queue.getMediaQueueState()).toBe('paused');
        expect(queue.isMediaQueuePaused()).toBe(true);
    });

    it('resumes reporting the real state after resumeAccountSync', async () => {
        const queue = await loadQueue(true);

        queue.pauseAccountSync();
        queue.resumeAccountSync();

        expect(queue.isMediaQueuePaused()).toBe(false);
        expect(queue.getMediaQueueState()).toBe('pending');
    });
});
