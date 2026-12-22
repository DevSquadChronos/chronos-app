import type { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DIR = '/tmp/chronos-app-test-clock-monitor';
const LOG = join(DIR, 'clock-changes.log');
const LOG_MAX_BYTES = 256 * 1024;

const { power } = vi.hoisted(() => ({ power: { emitter: null as EventEmitter | null } }));

vi.mock('electron', async () => {
    const { EventEmitter: Emitter } = await import('node:events');
    power.emitter = new Emitter();

    return { app: { getPath: () => DIR }, powerMonitor: power.emitter };
});

import { isClockVerified, onClockChanged, resetClock, TrustedDate } from '@/main/services/clock';
import { logClockChange } from '@/main/services/clock/log';
import { startClockMonitor, stopClockMonitor } from '@/main/services/clock/monitor';

const OS_MS = Date.UTC(2026, 10, 13, 12, 0, 0);
const HOUR = 3_600_000;
const SERVER_HEADER = 'Fri, 13 Nov 2026 15:00:00 GMT';
const SERVER_MS = Date.UTC(2026, 10, 13, 15, 0, 0);

let mono = 0;
const fetchMock = vi.fn();

function emitter(): EventEmitter {
    if (power.emitter === null) {
        throw new Error('powerMonitor mock missing');
    }

    return power.emitter;
}

function advance(ms: number): void {
    mono += ms;
    vi.advanceTimersByTime(ms);
}

function settle(): Promise<void> {
    return new Promise((resolve) => setImmediate(resolve));
}

function jumpOsClock(ms: number): void {
    vi.setSystemTime(Date.now() + ms);
}

function loggedChanges(): Array<Record<string, unknown>> {
    if (!existsSync(LOG)) {
        return [];
    }

    return readFileSync(LOG, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>);
}

function serverResponse(): Response {
    return new Response(null, { status: 204, headers: { date: SERVER_HEADER } });
}

beforeEach(() => {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    resetClock();
    mono = 50_000;
    vi.spyOn(performance, 'now').mockImplementation(() => mono);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(OS_MS);
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(serverResponse());
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
    stopClockMonitor();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    rmSync(DIR, { recursive: true, force: true });
});

describe('clock monitor detection', () => {
    it('logs nothing while the OS clock runs normally', () => {
        startClockMonitor();

        for (let i = 0; i < 30; i += 1) {
            advance(2_000);
        }

        expect(loggedChanges()).toEqual([]);
        expect(console.warn).not.toHaveBeenCalled();
    });

    it.each([
        ['+1 hour', HOUR],
        ['-1 hour', -HOUR],
        ['+1 day', 24 * HOUR],
        ['+30 seconds', 30_000],
        ['-30 seconds', -30_000]
    ])('detects a %s OS clock jump within one tick with its signed size', (_label, jump) => {
        startClockMonitor();
        advance(2_000);

        jumpOsClock(jump);
        advance(2_000);

        const changes = loggedChanges();
        expect(changes).toHaveLength(1);
        expect(changes[0].driftMs).toBe(jump);
        expect(changes[0].osAt).toBe(new Date(Date.now()).toISOString());
        expect(typeof changes[0].detectedAt).toBe('string');
        expect(changes[0].trustedOffsetMs).toBe(0);
        expect(console.warn).toHaveBeenCalledWith(
            '[clock] OS clock changed',
            expect.objectContaining({ driftMs: jump })
        );
    });

    it('notifies clock change listeners once per detected jump', () => {
        const listener = vi.fn();
        const unsubscribe = onClockChanged(listener);
        startClockMonitor();

        for (let i = 0; i < 5; i += 1) {
            advance(2_000);
        }

        expect(listener).not.toHaveBeenCalled();

        jumpOsClock(HOUR);
        advance(2_000);
        advance(2_000);
        unsubscribe();

        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('rebaselines after a detection so a jump is logged once', () => {
        startClockMonitor();
        jumpOsClock(HOUR);

        for (let i = 0; i < 10; i += 1) {
            advance(2_000);
        }

        expect(loggedChanges()).toHaveLength(1);
    });

    it('ignores jumps below the 30 second threshold', () => {
        startClockMonitor();
        jumpOsClock(29_000);
        advance(2_000);
        jumpOsClock(-29_000);
        advance(2_000);

        expect(loggedChanges()).toEqual([]);
    });

    it('reports the trusted offset once the server time is known', async () => {
        startClockMonitor();
        emitter().emit('resume');
        advance(2_000);
        await settle();
        expect(isClockVerified()).toBe(true);

        jumpOsClock(HOUR);
        advance(2_000);

        const [change] = loggedChanges();
        expect(change.driftMs).toBe(HOUR);
        expect(change.trustedOffsetMs).toBe(new TrustedDate().now() - Date.now());
        expect(change.detectedAt).toBe(new Date(new TrustedDate().now()).toISOString());
    });

    it('does not trigger on a time zone change', () => {
        const previous = process.env.TZ;

        try {
            startClockMonitor();
            process.env.TZ = 'America/New_York';
            advance(2_000);
            process.env.TZ = 'Asia/Tokyo';
            advance(2_000);
            process.env.TZ = 'Pacific/Chatham';
            advance(2_000);
        } finally {
            if (previous === undefined) {
                delete process.env.TZ;
            } else {
                process.env.TZ = previous;
            }
        }

        expect(loggedChanges()).toEqual([]);
    });

    it('does not trigger across sleep and wake', () => {
        startClockMonitor();
        advance(2_000);

        emitter().emit('suspend');
        jumpOsClock(3 * HOUR);
        advance(2_000);
        emitter().emit('resume');
        advance(2_000);
        advance(2_000);

        expect(loggedChanges()).toEqual([]);
    });

    it('does not trigger when the first tick after wake runs before the resume event', () => {
        startClockMonitor();
        emitter().emit('suspend');
        jumpOsClock(3 * HOUR);
        advance(2_000);
        advance(2_000);
        emitter().emit('resume');
        advance(2_000);

        expect(loggedChanges()).toEqual([]);
    });

    it('resumes detection on its own if the resume event never comes', () => {
        startClockMonitor();
        emitter().emit('suspend');

        for (let i = 0; i < 6; i += 1) {
            advance(2_000);
        }

        jumpOsClock(HOUR);
        advance(2_000);

        expect(loggedChanges()).toHaveLength(1);
    });

    it('does not trigger when a tick arrives very late', () => {
        startClockMonitor();
        mono += 20_000;
        jumpOsClock(60_000);
        advance(2_000);
        advance(2_000);

        expect(loggedChanges()).toEqual([]);
    });

    it('rebaselines on screen lock and unlock', () => {
        startClockMonitor();
        jumpOsClock(HOUR);
        emitter().emit('lock-screen');
        advance(2_000);
        emitter().emit('unlock-screen');
        advance(2_000);

        expect(loggedChanges()).toEqual([]);
    });
});

describe('clock change log', () => {
    const change = {
        detectedAt: '2026-11-13T12:00:00.000Z',
        osAt: '2026-11-13T13:00:00.000Z',
        driftMs: HOUR,
        trustedOffsetMs: -HOUR
    };

    it('appends one JSON line per change', () => {
        logClockChange(change);
        logClockChange({ ...change, driftMs: -HOUR });

        expect(loggedChanges()).toEqual([change, { ...change, driftMs: -HOUR }]);
    });

    it('rotates the file once it would pass the cap', () => {
        writeFileSync(LOG, 'x'.repeat(LOG_MAX_BYTES - 10));

        logClockChange(change);

        expect(statSync(`${LOG}.1`).size).toBe(LOG_MAX_BYTES - 10);
        expect(loggedChanges()).toEqual([change]);
    });

    it('never throws when the log cannot be written', () => {
        rmSync(DIR, { recursive: true, force: true });

        expect(() => logClockChange(change)).not.toThrow();
        expect(console.error).toHaveBeenCalled();
    });
});

describe('clock resync', () => {
    it('re-anchors the trusted clock from the server after wake', async () => {
        startClockMonitor();
        emitter().emit('suspend');
        emitter().emit('resume');

        expect(fetchMock).not.toHaveBeenCalled();
        advance(2_000);

        await vi.waitFor(() => expect(isClockVerified()).toBe(true));
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/up$/);
        expect(new TrustedDate().now()).toBe(SERVER_MS);
    });

    it('retries with backoff while the network is still down after wake', async () => {
        fetchMock
            .mockRejectedValueOnce(new Error('offline'))
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValue(serverResponse());
        startClockMonitor();
        emitter().emit('resume');

        advance(2_000);
        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
        await settle();
        expect(isClockVerified()).toBe(false);
        const offlineNow = new TrustedDate().now();
        expect(offlineNow).toBe(Date.now());

        advance(5_000);
        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
        await settle();
        advance(15_000);
        await vi.waitFor(() => expect(isClockVerified()).toBe(true));
        expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it('gives up after a few tries', async () => {
        fetchMock.mockRejectedValue(new Error('offline'));
        startClockMonitor();
        emitter().emit('resume');

        for (const delay of [2_000, 5_000, 15_000, 30_000]) {
            const calls = fetchMock.mock.calls.length;
            advance(delay);
            await vi.waitFor(() => expect(fetchMock.mock.calls).toHaveLength(calls + 1));
            await settle();
        }

        advance(60_000);
        await Promise.resolve();

        expect(fetchMock).toHaveBeenCalledTimes(4);
    });

    it('resyncs every five minutes without traffic', async () => {
        startClockMonitor();

        for (let i = 0; i < 149; i += 1) {
            advance(2_000);
        }

        expect(fetchMock).not.toHaveBeenCalled();

        advance(2_000);
        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

        for (let i = 0; i < 149; i += 1) {
            advance(2_000);
        }

        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

describe('clock monitor lifecycle', () => {
    it('starts and stops idempotently and leaves no timers or listeners', () => {
        startClockMonitor();
        startClockMonitor();

        expect(emitter().listenerCount('resume')).toBe(1);
        expect(emitter().listenerCount('suspend')).toBe(1);
        expect(vi.getTimerCount()).toBe(1);

        emitter().emit('resume');
        stopClockMonitor();
        stopClockMonitor();

        expect(vi.getTimerCount()).toBe(0);

        for (const event of ['suspend', 'resume', 'lock-screen', 'unlock-screen']) {
            expect(emitter().listenerCount(event)).toBe(0);
        }
    });

    it('detects again after a restart', () => {
        startClockMonitor();
        stopClockMonitor();
        startClockMonitor();
        jumpOsClock(-HOUR);
        advance(2_000);

        expect(loggedChanges()).toEqual([expect.objectContaining({ driftMs: -HOUR })]);
    });
});
