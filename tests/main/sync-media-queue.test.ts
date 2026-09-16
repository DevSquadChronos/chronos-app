import { describe, expect, it, vi } from 'vitest';

async function loadQueue() {
    vi.resetModules();
    return import('../../src/main/services/sync/media-queue');
}

describe('media queue', () => {
    it('reports idle with nothing pending', async () => {
        const queue = await loadQueue();

        expect(queue.getMediaQueueState(false)).toBe('idle');
    });

    it('reports pending when there is queued work', async () => {
        const queue = await loadQueue();

        expect(queue.getMediaQueueState(true)).toBe('pending');
    });

    it('reports paused regardless of queued work once paused', async () => {
        const queue = await loadQueue();

        queue.pauseAccountSync();

        expect(queue.getMediaQueueState(true)).toBe('paused');
        expect(queue.getMediaQueueState(false)).toBe('paused');
        expect(queue.isMediaQueuePaused()).toBe(true);
    });

    it('resumes reporting the real state after resumeAccountSync', async () => {
        const queue = await loadQueue();

        queue.pauseAccountSync();
        queue.resumeAccountSync();

        expect(queue.isMediaQueuePaused()).toBe(false);
        expect(queue.getMediaQueueState(true)).toBe('pending');
    });
});
