import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const notifySyncStateChanged = vi.fn();
const lookup = vi.fn();

vi.mock('../../src/main/services/sync/events', () => ({
    notifySyncStateChanged: (...args: unknown[]) => notifySyncStateChanged(...args)
}));

vi.mock('node:dns/promises', () => ({
    lookup: (...args: unknown[]) => lookup(...args)
}));

async function loadHeartbeat() {
    vi.resetModules();
    return import('../../src/main/services/sync/heartbeat');
}

async function tick(ms: number): Promise<void> {
    await vi.advanceTimersByTimeAsync(ms);
}

const INTERVAL_MS = 60_000;

describe('sync heartbeat', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        notifySyncStateChanged.mockReset();
        lookup.mockReset();
        lookup.mockResolvedValue({ address: '8.8.8.8', family: 4 });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('ticks on the given interval once started', async () => {
        const heartbeat = await loadHeartbeat();
        const onTick = vi.fn().mockResolvedValue(undefined);

        heartbeat.startHeartbeat(onTick, INTERVAL_MS);

        await tick(INTERVAL_MS);
        expect(onTick).toHaveBeenCalledTimes(1);

        await tick(INTERVAL_MS);
        expect(onTick).toHaveBeenCalledTimes(2);
    });

    it('does not tick before the interval elapses', async () => {
        const heartbeat = await loadHeartbeat();
        const onTick = vi.fn().mockResolvedValue(undefined);

        heartbeat.startHeartbeat(onTick, INTERVAL_MS);

        await tick(INTERVAL_MS - 1);
        expect(onTick).not.toHaveBeenCalled();
    });

    it('accepts a custom interval, e.g. from SYNC_HEARTBEAT_INTERVAL_MS', async () => {
        const heartbeat = await loadHeartbeat();
        const onTick = vi.fn().mockResolvedValue(undefined);

        heartbeat.startHeartbeat(onTick, 15_000);

        await tick(15_000);
        expect(onTick).toHaveBeenCalledTimes(1);

        await tick(INTERVAL_MS);
        expect(onTick).toHaveBeenCalledTimes(5);
    });

    it('stops ticking once stopped', async () => {
        const heartbeat = await loadHeartbeat();
        const onTick = vi.fn().mockResolvedValue(undefined);

        heartbeat.startHeartbeat(onTick, INTERVAL_MS);
        heartbeat.stopHeartbeat();

        await tick(INTERVAL_MS * 2);
        expect(onTick).not.toHaveBeenCalled();
    });

    it('restarting the heartbeat replaces the previous tick and timer', async () => {
        const heartbeat = await loadHeartbeat();
        const first = vi.fn().mockResolvedValue(undefined);
        const second = vi.fn().mockResolvedValue(undefined);

        heartbeat.startHeartbeat(first, INTERVAL_MS);
        heartbeat.startHeartbeat(second, INTERVAL_MS);

        await tick(INTERVAL_MS);

        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledTimes(1);
    });

    describe('connectivity check', () => {
        it('reports online by default, before any tick has run', async () => {
            const heartbeat = await loadHeartbeat();

            expect(heartbeat.isOnline()).toBe(true);
        });

        it('resolves a well-known public host on every tick, never the app backend', async () => {
            const heartbeat = await loadHeartbeat();

            heartbeat.startHeartbeat(vi.fn().mockResolvedValue(undefined), INTERVAL_MS);
            await tick(INTERVAL_MS);

            expect(lookup).toHaveBeenCalledTimes(1);
            expect(lookup.mock.calls[0][0]).not.toMatch(/localhost|dtt-admin/i);
        });

        it('flips offline when the lookup fails, and notifies once', async () => {
            lookup.mockRejectedValue(new Error('ENOTFOUND'));

            const heartbeat = await loadHeartbeat();
            heartbeat.startHeartbeat(vi.fn().mockResolvedValue(undefined), INTERVAL_MS);
            await tick(INTERVAL_MS);

            expect(heartbeat.isOnline()).toBe(false);
            expect(notifySyncStateChanged).toHaveBeenCalledTimes(1);
        });

        it('does not notify again while offline stays offline across ticks', async () => {
            lookup.mockRejectedValue(new Error('ENOTFOUND'));

            const heartbeat = await loadHeartbeat();
            heartbeat.startHeartbeat(vi.fn().mockResolvedValue(undefined), INTERVAL_MS);
            await tick(INTERVAL_MS);
            await tick(INTERVAL_MS);

            expect(notifySyncStateChanged).toHaveBeenCalledTimes(1);
        });

        it('flips back online and notifies once reachable again', async () => {
            lookup
                .mockRejectedValueOnce(new Error('ENOTFOUND'))
                .mockResolvedValueOnce({ address: '8.8.8.8', family: 4 });

            const heartbeat = await loadHeartbeat();
            heartbeat.startHeartbeat(vi.fn().mockResolvedValue(undefined), INTERVAL_MS);
            await tick(INTERVAL_MS);
            await tick(INTERVAL_MS);

            expect(heartbeat.isOnline()).toBe(true);
            expect(notifySyncStateChanged).toHaveBeenCalledTimes(2);
        });

        it('runs the connectivity check before calling the tick callback', async () => {
            const order: string[] = [];
            lookup.mockImplementation(async () => {
                order.push('lookup');
                return { address: '8.8.8.8', family: 4 };
            });

            const heartbeat = await loadHeartbeat();
            heartbeat.startHeartbeat(async () => {
                order.push('onTick');
            }, INTERVAL_MS);

            await tick(INTERVAL_MS);

            expect(order).toEqual(['lookup', 'onTick']);
        });
    });
});
