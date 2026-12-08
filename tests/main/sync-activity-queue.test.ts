import { describe, expect, it, vi } from 'vitest';

async function loadQueue(hasPending = false) {
    vi.resetModules();

    const queue = await import('@/main/services/sync/activity-queue');

    queue.setActivityQueuePendingProvider(() => hasPending);

    return queue;
}

describe('activity queue', () => {
    it('reports idle with nothing pending', async () => {
        const queue = await loadQueue(false);

        expect(queue.getActivityQueueState()).toBe('idle');
    });

    it('reports pending when there is queued work', async () => {
        const queue = await loadQueue(true);

        expect(queue.getActivityQueueState()).toBe('pending');
    });

    it('reports idle before a provider is registered', async () => {
        vi.resetModules();

        const queue = await import('@/main/services/sync/activity-queue');

        expect(queue.getActivityQueueState()).toBe('idle');
    });

    it('reports paused regardless of queued work once paused', async () => {
        const queue = await loadQueue(true);

        queue.pauseAccountSync();

        expect(queue.getActivityQueueState()).toBe('paused');
        expect(queue.isActivityQueuePaused()).toBe(true);
    });

    it('resumes reporting the real state after resumeAccountSync', async () => {
        const queue = await loadQueue(true);

        queue.pauseAccountSync();
        queue.resumeAccountSync();

        expect(queue.isActivityQueuePaused()).toBe(false);
        expect(queue.getActivityQueueState()).toBe('pending');
    });
});
