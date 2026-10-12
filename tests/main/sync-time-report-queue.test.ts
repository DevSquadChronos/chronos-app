import { describe, expect, it, vi } from 'vitest';

async function loadQueue(hasPending = false) {
    vi.resetModules();

    const queue = await import('@/main/services/sync/time-report-queue');

    queue.setTimeReportQueuePendingProvider(() => hasPending);

    return queue;
}

describe('time report queue', () => {
    it('reports idle with nothing pending', async () => {
        const queue = await loadQueue(false);

        expect(queue.getTimeReportQueueState()).toBe('idle');
    });

    it('reports pending when there is queued work', async () => {
        const queue = await loadQueue(true);

        expect(queue.getTimeReportQueueState()).toBe('pending');
    });

    it('reports idle before a provider is registered', async () => {
        vi.resetModules();

        const queue = await import('@/main/services/sync/time-report-queue');

        expect(queue.getTimeReportQueueState()).toBe('idle');
    });

    it('reports paused regardless of queued work once paused', async () => {
        const queue = await loadQueue(true);

        queue.pauseAccountSync();

        expect(queue.getTimeReportQueueState()).toBe('paused');
        expect(queue.isTimeReportQueuePaused()).toBe(true);
    });

    it('resumes reporting the real state after resumeAccountSync', async () => {
        const queue = await loadQueue(true);

        queue.pauseAccountSync();
        queue.resumeAccountSync();

        expect(queue.isTimeReportQueuePaused()).toBe(false);
        expect(queue.getTimeReportQueueState()).toBe('pending');
    });
});
