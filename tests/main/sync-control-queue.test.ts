import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrackingSession } from '../../src/main/types/models';

async function loadQueue() {
    vi.resetModules();
    return import('../../src/main/services/sync/control-queue');
}

function session(overrides: Partial<TrackingSession> = {}): TrackingSession {
    return {
        clientSessionId: 'session-1',
        memberId: 'member-1',
        organizationSlug: 'atlas-labs',
        taskId: 501,
        taskTitle: 'Offline sync',
        projectName: 'Mobile App',
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        accumulatedMs: 0,
        runningSince: null,
        runningSinceMono: null,
        periods: [{ startedAt: '2026-09-04T13:00:00.000Z', endedAt: null }],
        syncState: 'pending',
        timeEntryId: null,
        ...overrides
    };
}

const getWindow = () => null;

describe('control queue', () => {
    it('reports idle with nothing pending', async () => {
        const queue = await loadQueue();

        expect(queue.getControlQueueState()).toBe('idle');
    });

    it('reports pending once a failed sync is marked', async () => {
        const queue = await loadQueue();

        queue.markPending(session(), 'token', getWindow, vi.fn());

        expect(queue.getControlQueueState()).toBe('pending');
    });

    it('never gives up on its own — stays pending until retryPending is asked to try', async () => {
        const queue = await loadQueue();
        const attemptSync = vi.fn().mockResolvedValue('failed');

        queue.markPending(session(), 'token', getWindow, attemptSync);

        for (let i = 0; i < 5; i += 1) {
            await queue.retryPending();
        }

        expect(attemptSync).toHaveBeenCalledTimes(5);
        expect(queue.getControlQueueState()).toBe('pending');
    });

    it('clears the pending item once a retry succeeds', async () => {
        const queue = await loadQueue();
        const attemptSync = vi.fn().mockResolvedValue('synced');

        queue.markPending(session(), 'token', getWindow, attemptSync);
        await queue.retryPending();

        expect(queue.getControlQueueState()).toBe('idle');
    });

    it('clears the pending item once the server rejects it for good', async () => {
        const queue = await loadQueue();
        const attemptSync = vi.fn().mockResolvedValue('rejected');

        queue.markPending(session(), 'token', getWindow, attemptSync);
        await queue.retryPending();

        expect(queue.getControlQueueState()).toBe('idle');
        expect(attemptSync).toHaveBeenCalledTimes(1);
    });

    it('does nothing when nothing is pending', async () => {
        const queue = await loadQueue();

        await expect(queue.retryPending()).resolves.toBeUndefined();
    });

    it('overwrites the pending item for the same session with the latest transition', async () => {
        const queue = await loadQueue();
        const first = vi.fn().mockResolvedValue('failed');
        const second = vi.fn().mockResolvedValue('failed');

        queue.markPending(session(), 'token', getWindow, first);
        queue.markPending(session(), 'token', getWindow, second);

        await queue.retryPending();

        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledTimes(1);
    });

    it('clearPending removes an item directly, without attempting it', async () => {
        const queue = await loadQueue();
        const attemptSync = vi.fn();

        queue.markPending(session(), 'token', getWindow, attemptSync);
        queue.clearPending('session-1');

        expect(queue.getControlQueueState()).toBe('idle');
        await queue.retryPending();
        expect(attemptSync).not.toHaveBeenCalled();
    });

    it('pausing clears every pending item and blocks new ones from being marked', async () => {
        const queue = await loadQueue();
        const attemptSync = vi.fn().mockResolvedValue('failed');

        queue.markPending(session(), 'token', getWindow, attemptSync);
        queue.pauseAccountSync();

        expect(queue.getControlQueueState()).toBe('paused');

        queue.markPending(session(), 'token', getWindow, attemptSync);
        await queue.retryPending();

        expect(attemptSync).not.toHaveBeenCalled();
    });

    it('resumes accepting pending items after resumeAccountSync', async () => {
        const queue = await loadQueue();
        const attemptSync = vi.fn().mockResolvedValue('failed');

        queue.pauseAccountSync();
        queue.resumeAccountSync();
        queue.markPending(session(), 'token', getWindow, attemptSync);

        await queue.retryPending();
        expect(attemptSync).toHaveBeenCalledTimes(1);
    });
});
