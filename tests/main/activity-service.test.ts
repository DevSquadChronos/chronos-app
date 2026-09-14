import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SAMPLE_INTERVAL_MS = 60_000;

const getSystemIdleTime = vi.fn();

vi.mock('electron', () => ({
    powerMonitor: { getSystemIdleTime: () => getSystemIdleTime() }
}));

let clock = 0;

async function loadService() {
    vi.resetModules();
    return import('../../src/main/services/activity');
}

function tick(idleSeconds: number, elapsedMinutes = 1) {
    getSystemIdleTime.mockReturnValue(idleSeconds);
    clock += elapsedMinutes * SAMPLE_INTERVAL_MS;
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
    it('reports every minute as active when input never stops', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let minute = 0; minute < 10; minute += 1) tick(5);

        expect(service.takeIntervalActivity()).toBe(100);
    });

    it('reports no activity when the member never touches the machine', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let minute = 0; minute < 10; minute += 1) tick(600);

        expect(service.takeIntervalActivity()).toBe(0);
    });

    it('reports the share of the minutes that saw input', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let minute = 0; minute < 4; minute += 1) tick(10);
        for (let minute = 0; minute < 6; minute += 1) tick(600);

        expect(service.takeIntervalActivity()).toBe(40);
    });

    it('counts a minute as active only when the last input fell inside it', async () => {
        const service = await loadService();

        service.startActivitySampling();

        tick(59);
        tick(60);

        expect(service.takeIntervalActivity()).toBe(50);
    });

    it('reports nothing when no full minute was sampled', async () => {
        const service = await loadService();

        service.startActivitySampling();

        expect(service.takeIntervalActivity()).toBeNull();
    });

    it('consumes the minutes it reports so the next interval starts from nothing', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let minute = 0; minute < 5; minute += 1) tick(5);

        expect(service.takeIntervalActivity()).toBe(100);
        expect(service.takeIntervalActivity()).toBeNull();
    });

    it('measures the interval after a read without the minutes that came before it', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let minute = 0; minute < 4; minute += 1) tick(5);

        expect(service.takeIntervalActivity()).toBe(100);

        for (let minute = 0; minute < 4; minute += 1) tick(600);

        expect(service.takeIntervalActivity()).toBe(0);
    });

    it('drops the accumulated minutes when sampling stops', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let minute = 0; minute < 5; minute += 1) tick(5);

        service.stopActivitySampling();

        expect(service.takeIntervalActivity()).toBeNull();
    });

    it('starts a new session from zero instead of inheriting the previous one', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let minute = 0; minute < 5; minute += 1) tick(5);

        service.stopActivitySampling();
        service.startActivitySampling();

        for (let minute = 0; minute < 5; minute += 1) tick(600);

        expect(service.takeIntervalActivity()).toBe(0);
    });

    it('stops sampling when told to, so a paused session accumulates nothing', async () => {
        const service = await loadService();

        service.startActivitySampling();
        service.stopActivitySampling();

        tick(5);

        expect(service.takeIntervalActivity()).toBeNull();
    });

    it('counts the minutes a sleeping machine skipped as inactive', async () => {
        const service = await loadService();

        service.startActivitySampling();

        tick(5);
        tick(5, 5);

        expect(service.takeIntervalActivity()).toBe(33);
    });

    it('counts a minute as inactive when the idle time cannot be read', async () => {
        const service = await loadService();

        service.startActivitySampling();

        tick(5);
        tick(5);
        tickThrowing();
        tickThrowing();

        expect(service.takeIntervalActivity()).toBe(50);
    });

    it('reports a failing idle read once instead of every minute', async () => {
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
