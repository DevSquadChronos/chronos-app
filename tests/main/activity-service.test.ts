import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SAMPLE_INTERVAL_MS = 10_000;

const consumeActivitySampleSignal = vi.fn();
const consumeEventCounts = vi.fn();
const consumeMeetingApp = vi.fn();

vi.mock('@/main/services/idle-sidecar', () => ({
    consumeActivitySampleSignal: () => consumeActivitySampleSignal(),
    consumeEventCounts: () => consumeEventCounts(),
    consumeMeetingApp: () => consumeMeetingApp()
}));

let clock = 0;

async function loadService() {
    vi.resetModules();

    return import('@/main/services/activity');
}

function tickSignal(mouseIdleSeconds: number, keyboardIdleSeconds: number, elapsedSamples = 1) {
    consumeActivitySampleSignal.mockReturnValue({
        mouseIdleMs: mouseIdleSeconds * 1000,
        keyboardIdleMs: keyboardIdleSeconds * 1000,
        source: 'sidecar'
    });
    clock += elapsedSamples * SAMPLE_INTERVAL_MS;
    vi.advanceTimersByTime(SAMPLE_INTERVAL_MS);
}

function tick(idleSeconds: number, elapsedSamples = 1) {
    tickSignal(idleSeconds, idleSeconds, elapsedSamples);
}

beforeEach(() => {
    clock = 0;
    consumeActivitySampleSignal.mockReset();
    consumeEventCounts.mockReset();
    consumeEventCounts.mockReturnValue(null);
    consumeMeetingApp.mockReset();
    consumeMeetingApp.mockReturnValue(null);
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

        for (let sample = 0; sample < 10; sample += 1) {
            tick(5);
        }

        expect(service.takeIntervalActivity()).toEqual({
            mousePercent: 100,
            keyboardPercent: 100,
            keystrokes: null,
            mouseMovements: null,
            meetingApp: null
        });
    });

    it('reports no activity when the member never touches the machine', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 10; sample += 1) {
            tick(600);
        }

        expect(service.takeIntervalActivity()).toEqual({
            mousePercent: 0,
            keyboardPercent: 0,
            keystrokes: null,
            mouseMovements: null,
            meetingApp: null
        });
    });

    it('reports the share of the samples that saw input', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 4; sample += 1) {
            tick(5);
        }

        for (let sample = 0; sample < 6; sample += 1) {
            tick(600);
        }

        expect(service.takeIntervalActivity()).toEqual({
            mousePercent: 40,
            keyboardPercent: 40,
            keystrokes: null,
            mouseMovements: null,
            meetingApp: null
        });
    });

    it('resolves an interval finer than the whole minutes it spans', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 37; sample += 1) {
            tick(5);
        }

        for (let sample = 0; sample < 23; sample += 1) {
            tick(600);
        }

        expect(service.takeIntervalActivity()).toEqual({
            mousePercent: 62,
            keyboardPercent: 62,
            keystrokes: null,
            mouseMovements: null,
            meetingApp: null
        });
    });

    it('counts a sample as active only when the last input fell inside it', async () => {
        const service = await loadService();

        service.startActivitySampling();

        tick(9);
        tick(10);

        expect(service.takeIntervalActivity()).toEqual({
            mousePercent: 50,
            keyboardPercent: 50,
            keystrokes: null,
            mouseMovements: null,
            meetingApp: null
        });
    });

    it('tracks mouse and keyboard activity independently', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 5; sample += 1) {
            tickSignal(5, 600);
        }

        for (let sample = 0; sample < 5; sample += 1) {
            tickSignal(600, 5);
        }

        expect(service.takeIntervalActivity()).toEqual({
            mousePercent: 50,
            keyboardPercent: 50,
            keystrokes: null,
            mouseMovements: null,
            meetingApp: null
        });
    });

    it('reports full mouse activity with zero keyboard activity when only the mouse is used', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 10; sample += 1) {
            tickSignal(5, 600);
        }

        expect(service.takeIntervalActivity()).toEqual({
            mousePercent: 100,
            keyboardPercent: 0,
            keystrokes: null,
            mouseMovements: null,
            meetingApp: null
        });
    });

    it('reports nothing when no sample was taken', async () => {
        const service = await loadService();

        service.startActivitySampling();

        expect(service.takeIntervalActivity()).toBeNull();
    });

    it('consumes the samples it reports so the next interval starts from nothing', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 5; sample += 1) {
            tick(5);
        }

        expect(service.takeIntervalActivity()).toEqual({
            mousePercent: 100,
            keyboardPercent: 100,
            keystrokes: null,
            mouseMovements: null,
            meetingApp: null
        });
        expect(service.takeIntervalActivity()).toBeNull();
    });

    it('measures the interval after a read without the samples that came before it', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 4; sample += 1) {
            tick(5);
        }

        expect(service.takeIntervalActivity()).toEqual({
            mousePercent: 100,
            keyboardPercent: 100,
            keystrokes: null,
            mouseMovements: null,
            meetingApp: null
        });

        for (let sample = 0; sample < 4; sample += 1) {
            tick(600);
        }

        expect(service.takeIntervalActivity()).toEqual({
            mousePercent: 0,
            keyboardPercent: 0,
            keystrokes: null,
            mouseMovements: null,
            meetingApp: null
        });
    });

    it('drops the accumulated samples when sampling stops', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 5; sample += 1) {
            tick(5);
        }

        service.stopActivitySampling();

        expect(service.takeIntervalActivity()).toBeNull();
    });

    it('starts a new session from zero instead of inheriting the previous one', async () => {
        const service = await loadService();

        service.startActivitySampling();

        for (let sample = 0; sample < 5; sample += 1) {
            tick(5);
        }

        service.stopActivitySampling();
        service.startActivitySampling();

        for (let sample = 0; sample < 5; sample += 1) {
            tick(600);
        }

        expect(service.takeIntervalActivity()).toEqual({
            mousePercent: 0,
            keyboardPercent: 0,
            keystrokes: null,
            mouseMovements: null,
            meetingApp: null
        });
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

        expect(service.takeIntervalActivity()).toEqual({
            mousePercent: 33,
            keyboardPercent: 33,
            keystrokes: null,
            mouseMovements: null,
            meetingApp: null
        });
    });

    it('reports the raw counts the sidecar saw since the previous sample', async () => {
        const service = await loadService();

        service.startActivitySampling();
        tick(5);
        consumeEventCounts.mockReturnValue({ keystrokes: 57, mouseMovements: 210 });

        expect(service.takeIntervalActivity()).toMatchObject({
            keystrokes: 57,
            mouseMovements: 210,
            meetingApp: null
        });
    });

    it('drains the counts on every read so a sample never carries the previous one', async () => {
        const service = await loadService();

        service.startActivitySampling();
        consumeEventCounts.mockClear();
        tick(5);
        service.takeIntervalActivity();

        expect(consumeEventCounts).toHaveBeenCalledTimes(1);
    });

    it('caps each count at 1,000,000', async () => {
        const service = await loadService();

        service.startActivitySampling();
        tick(5);
        consumeEventCounts.mockReturnValue({ keystrokes: 2_500_000, mouseMovements: 1_000_001 });

        expect(service.takeIntervalActivity()).toMatchObject({
            keystrokes: 1_000_000,
            mouseMovements: 1_000_000,
            meetingApp: null
        });
    });

    it('reports null counts, never zero, when the sidecar could not measure them', async () => {
        const service = await loadService();

        service.startActivitySampling();
        tick(5);
        consumeEventCounts.mockReturnValue(null);

        expect(service.takeIntervalActivity()).toMatchObject({
            keystrokes: null,
            mouseMovements: null,
            meetingApp: null
        });
    });

    it('has a full sample only once a sample interval has passed since the last take', async () => {
        const service = await loadService();

        expect(service.hasFullSample()).toBe(false);

        service.startActivitySampling();
        expect(service.hasFullSample()).toBe(false);

        tick(5);
        expect(service.hasFullSample()).toBe(true);

        service.takeIntervalActivity();
        clock += SAMPLE_INTERVAL_MS / 10;
        expect(service.hasFullSample()).toBe(false);

        service.stopActivitySampling();
        clock += SAMPLE_INTERVAL_MS;
        expect(service.hasFullSample()).toBe(false);
    });
});

describe('activity service meeting minute', () => {
    it('carries the meeting app of the minute with the interval activity', async () => {
        consumeMeetingApp.mockReturnValue('zoom');

        const service = await loadService();

        service.startActivitySampling();
        tick(5);

        expect(service.takeIntervalActivity()).toEqual(
            expect.objectContaining({ meetingApp: 'zoom' })
        );
    });

    it('drains the meeting tally even when no sample was taken', async () => {
        const service = await loadService();

        service.startActivitySampling();
        consumeMeetingApp.mockClear();

        expect(service.takeIntervalActivity()).toBeNull();
        expect(consumeMeetingApp).toHaveBeenCalledTimes(1);
    });

    it('starts a new window from nothing when sampling starts', async () => {
        const service = await loadService();

        consumeMeetingApp.mockClear();
        service.startActivitySampling();

        expect(consumeMeetingApp).toHaveBeenCalledTimes(1);
    });
});
