import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SAMPLE_INTERVAL_MS = 10_000;

const getSystemIdleTime = vi.fn();

vi.mock('electron', () => ({
    powerMonitor: { getSystemIdleTime: () => getSystemIdleTime() }
}));

let clock = 0;

async function loadService() {
    vi.resetModules();
    return import('../../src/main/services/activity');
}

function tick(idleSeconds: number, elapsedSamples = 1) {
    getSystemIdleTime.mockReturnValue(idleSeconds);
    clock += elapsedSamples * SAMPLE_INTERVAL_MS;
    vi.advanceTimersByTime(SAMPLE_INTERVAL_MS);
}

function tickThrowing() {
    getSystemIdleTime.mockImplementation(() => {
        throw new Error('idle time unavailable');
    });
    clock += SAMPLE_INTERVAL_MS;
    vi.advanceTimersByTime(SAMPLE_INTERVAL_MS);
}

beforeEach(() => {
    clock = 0;
    getSystemIdleTime.mockReset();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('activity service', () => {
    it('reports every sample as active when input never stops', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 10; sample += 1) tick(5);

        expect(service.takeIntervalActivity()).toBe(100);
    });

    it('reports no activity when the member never touches the machine', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 10; sample += 1) tick(600);

        expect(service.takeIntervalActivity()).toBe(0);
    });

    it('reports the share of the samples that saw input', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 4; sample += 1) tick(5);
        for (let sample = 0; sample < 6; sample += 1) tick(600);

        expect(service.takeIntervalActivity()).toBe(40);
    });

    it('resolves an interval finer than the whole minutes it spans', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 37; sample += 1) tick(5);
        for (let sample = 0; sample < 23; sample += 1) tick(600);

        expect(service.takeIntervalActivity()).toBe(62);
    });

    it('counts a sample as active only when the last input fell inside it', async () => {
        const service = await loadService();

        service.startActivitySampling();

        tick(9);
        tick(10);

        expect(service.takeIntervalActivity()).toBe(50);
    });

    it('reports nothing when no sample was taken', async () => {
        const service = await loadService();

        service.startActivitySampling();

        expect(service.takeIntervalActivity()).toBeNull();
    });

    it('consumes the samples it reports so the next interval starts from nothing', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 5; sample += 1) tick(5);

        expect(service.takeIntervalActivity()).toBe(100);
        expect(service.takeIntervalActivity()).toBeNull();
    });

    it('measures the interval after a read without the samples that came before it', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 4; sample += 1) tick(5);

        expect(service.takeIntervalActivity()).toBe(100);

        for (let sample = 0; sample < 4; sample += 1) tick(600);

        expect(service.takeIntervalActivity()).toBe(0);
    });

    it('drops the accumulated samples when sampling stops', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 5; sample += 1) tick(5);

        service.stopActivitySampling();

        expect(service.takeIntervalActivity()).toBeNull();
    });

    it('starts a new session from zero instead of inheriting the previous one', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 5; sample += 1) tick(5);

        service.stopActivitySampling();
        service.startActivitySampling();

        for (let sample = 0; sample < 5; sample += 1) tick(600);

        expect(service.takeIntervalActivity()).toBe(0);
    });

    it('stops sampling when told to, so a paused session accumulates nothing', async () => {
        const service = await loadService();

        service.startActivitySampling();
        service.stopActivitySampling();

        tick(5);

        expect(service.takeIntervalActivity()).toBeNull();
    });

    it('counts the samples a sleeping machine skipped as inactive', async () => {
        const service = await loadService();

        service.startActivitySampling();

        tick(5);
        tick(5, 5);

        expect(service.takeIntervalActivity()).toBe(33);
    });

    it('counts a sample as inactive when the idle time cannot be read', async () => {
        const service = await loadService();

        service.startActivitySampling();

        tick(5);
        tick(5);
        tickThrowing();
        tickThrowing();

        expect(service.takeIntervalActivity()).toBe(50);
    });

    it('reports a failing idle read once instead of on every sample', async () => {
        const service = await loadService();

        service.startActivitySampling();

        tickThrowing();
        tickThrowing();
        tickThrowing();

        expect(console.error).toHaveBeenCalledTimes(1);
    });

    it('never lets a failing idle read reach the caller', async () => {
        const service = await loadService();

        service.startActivitySampling();

        expect(() => tickThrowing()).not.toThrow();
        expect(() => service.takeIntervalActivity()).not.toThrow();
    });
});
