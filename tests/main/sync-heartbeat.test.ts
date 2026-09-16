import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function loadHeartbeat() {
    vi.resetModules();
    return import('../../src/main/services/sync/heartbeat');
}

describe('sync heartbeat', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('ticks every 60 seconds by default once started', async () => {
        const heartbeat = await loadHeartbeat();
        const tick = vi.fn().mockResolvedValue(undefined);

        heartbeat.startHeartbeat(tick);

        await vi.advanceTimersByTimeAsync(60_000);
        expect(tick).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(60_000);
        expect(tick).toHaveBeenCalledTimes(2);
    });

    it('does not tick before the interval elapses', async () => {
        const heartbeat = await loadHeartbeat();
        const tick = vi.fn().mockResolvedValue(undefined);

        heartbeat.startHeartbeat(tick);

        await vi.advanceTimersByTimeAsync(59_999);
        expect(tick).not.toHaveBeenCalled();
    });

    it('accepts a custom interval, e.g. from SYNC_HEARTBEAT_INTERVAL_MS', async () => {
        const heartbeat = await loadHeartbeat();
        const tick = vi.fn().mockResolvedValue(undefined);

        heartbeat.startHeartbeat(tick, 15_000);

        await vi.advanceTimersByTimeAsync(15_000);
        expect(tick).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(60_000);
        expect(tick).toHaveBeenCalledTimes(5);
    });

    it('stops ticking once stopped', async () => {
        const heartbeat = await loadHeartbeat();
        const tick = vi.fn().mockResolvedValue(undefined);

        heartbeat.startHeartbeat(tick);
        heartbeat.stopHeartbeat();

        await vi.advanceTimersByTimeAsync(120_000);
        expect(tick).not.toHaveBeenCalled();
    });

    it('restarting the heartbeat replaces the previous tick and timer', async () => {
        const heartbeat = await loadHeartbeat();
        const first = vi.fn().mockResolvedValue(undefined);
        const second = vi.fn().mockResolvedValue(undefined);

        heartbeat.startHeartbeat(first);
        heartbeat.startHeartbeat(second);

        await vi.advanceTimersByTimeAsync(60_000);

        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledTimes(1);
    });
});
