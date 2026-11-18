import { beforeEach, describe, expect, it, vi } from 'vitest';

const getControlQueueState = vi.fn();
const getMediaQueueState = vi.fn();
const getActivityQueueState = vi.fn();
const getTimeReportQueueState = vi.fn();
const isOnline = vi.fn();

vi.mock('@/main/services/sync/control-queue', () => ({
    getControlQueueState: (...args: unknown[]) => getControlQueueState(...args)
}));

vi.mock('@/main/services/sync/media-queue', () => ({
    getMediaQueueState: (...args: unknown[]) => getMediaQueueState(...args)
}));

vi.mock('@/main/services/sync/activity-queue', () => ({
    getActivityQueueState: (...args: unknown[]) => getActivityQueueState(...args)
}));

vi.mock('@/main/services/sync/time-report-queue', () => ({
    getTimeReportQueueState: (...args: unknown[]) => getTimeReportQueueState(...args)
}));

vi.mock('@/main/services/sync/heartbeat', () => ({
    isOnline: (...args: unknown[]) => isOnline(...args)
}));

async function loadStatus() {
    vi.resetModules();

    return import('@/main/services/sync/status');
}

describe('sync status', () => {
    beforeEach(() => {
        getControlQueueState.mockReset();
        getMediaQueueState.mockReset();
        getActivityQueueState.mockReset();
        getTimeReportQueueState.mockReset();
        isOnline.mockReset();
        getControlQueueState.mockReturnValue('idle');
        getMediaQueueState.mockReturnValue('idle');
        getActivityQueueState.mockReturnValue('idle');
        getTimeReportQueueState.mockReturnValue('idle');
        isOnline.mockReturnValue(true);
    });

    it('reports online true and syncStuck false when all queues are idle and online', async () => {
        const status = await loadStatus();

        expect(status.getSyncStatus()).toEqual({
            controlQueue: 'idle',
            mediaQueue: 'idle',
            activityQueue: 'idle',
            timeReportQueue: 'idle',
            online: true,
            syncStuck: false
        });
    });

    describe('online — pure connectivity, never affected by queue state', () => {
        it('reports online false only when the connectivity check has failed', async () => {
            isOnline.mockReturnValue(false);

            const status = await loadStatus();

            expect(status.getSyncStatus().online).toBe(false);
        });

        it('reports online true even with every queue stuck retrying, as long as reachable', async () => {
            getControlQueueState.mockReturnValue('pending');
            getMediaQueueState.mockReturnValue('pending');
            getActivityQueueState.mockReturnValue('pending');
            getTimeReportQueueState.mockReturnValue('pending');

            const status = await loadStatus();

            expect(status.getSyncStatus().online).toBe(true);
        });
    });

    describe('syncStuck — a queue genuinely failing while online', () => {
        it('reports syncStuck true when the control queue is retrying', async () => {
            getControlQueueState.mockReturnValue('pending');

            const status = await loadStatus();

            expect(status.getSyncStatus().syncStuck).toBe(true);
        });

        it('reports syncStuck true when the media queue is retrying', async () => {
            getMediaQueueState.mockReturnValue('pending');

            const status = await loadStatus();

            expect(status.getSyncStatus().syncStuck).toBe(true);
        });

        it('reports syncStuck true when the activity queue is retrying', async () => {
            getActivityQueueState.mockReturnValue('pending');

            const status = await loadStatus();

            expect(status.getSyncStatus().syncStuck).toBe(true);
        });

        it('reports syncStuck true when the time report queue is retrying', async () => {
            getTimeReportQueueState.mockReturnValue('pending');

            const status = await loadStatus();

            expect(status.getSyncStatus().syncStuck).toBe(true);
        });

        it('does not count a paused queue as stuck (that is a separate reauth state)', async () => {
            getControlQueueState.mockReturnValue('paused');
            getMediaQueueState.mockReturnValue('paused');
            getActivityQueueState.mockReturnValue('paused');
            getTimeReportQueueState.mockReturnValue('paused');

            const status = await loadStatus();

            expect(status.getSyncStatus().syncStuck).toBe(false);
        });

        it('stays false while offline even if a queue still reads pending — no internet already explains it', async () => {
            isOnline.mockReturnValue(false);
            getControlQueueState.mockReturnValue('pending');

            const status = await loadStatus();

            expect(status.getSyncStatus()).toMatchObject({ online: false, syncStuck: false });
        });
    });
});
