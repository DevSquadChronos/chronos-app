import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const spawnMock = vi.fn();
const getSystemIdleTime = vi.fn();

vi.mock('node:child_process', () => ({
    spawn: (...args: unknown[]) => spawnMock(...args)
}));

vi.mock('electron', () => ({
    app: { isPackaged: false },
    powerMonitor: { getSystemIdleTime: () => getSystemIdleTime() }
}));

type FakeChild = EventEmitter & { stdout: Readable; kill: ReturnType<typeof vi.fn> };

function createFakeChild(): FakeChild {
    const stdout = new Readable({ read() {} });
    const child = new EventEmitter() as FakeChild;

    child.stdout = stdout;
    child.kill = vi.fn();

    return child;
}

function emitLine(stdout: Readable, payload: unknown): void {
    stdout.push(Buffer.from(`${JSON.stringify(payload)}\n`));
}

function flush(): Promise<void> {
    return new Promise((resolve) => setImmediate(resolve));
}

async function loadService() {
    vi.resetModules();

    return import('@/main/services/idle-sidecar');
}

describe('idle sidecar service', () => {
    beforeEach(() => {
        spawnMock.mockReset();
        getSystemIdleTime.mockReset();
        getSystemIdleTime.mockReturnValue(42);
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('spawns the sidecar binary exactly once per start', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);

        const service = await loadService();
        service.startIdleSidecar();

        expect(spawnMock).toHaveBeenCalledTimes(1);
        expect(spawnMock.mock.calls[0][0]).toEqual(expect.any(String));
    });

    it('reports the sidecar reading once it emits a line', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);

        const service = await loadService();
        service.startIdleSidecar();

        emitLine(child.stdout, { mouseIdleMs: 111, keyboardIdleMs: 222 });
        await flush();

        expect(service.consumeIdleWatchSignal()).toEqual({
            mouseIdleMs: 111,
            keyboardIdleMs: 222,
            source: 'sidecar'
        });
    });

    it('discards a malformed line and keeps the accumulated minimum', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);

        const service = await loadService();
        service.startIdleSidecar();

        emitLine(child.stdout, { mouseIdleMs: 5, keyboardIdleMs: 9 });
        await flush();
        child.stdout.push(Buffer.from('not json\n'));
        await flush();

        expect(service.consumeIdleWatchSignal()).toEqual({
            mouseIdleMs: 5,
            keyboardIdleMs: 9,
            source: 'sidecar'
        });
    });

    it('falls back to the combined idle signal before the sidecar reports anything', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);

        const service = await loadService();
        service.startIdleSidecar();

        expect(service.consumeIdleWatchSignal()).toEqual({
            mouseIdleMs: 42_000,
            keyboardIdleMs: 42_000,
            source: 'fallback'
        });
    });

    it('falls back and logs once when spawn throws, then schedules a respawn attempt', async () => {
        spawnMock.mockImplementation(() => {
            throw new Error('binary not found');
        });

        const service = await loadService();
        service.startIdleSidecar();

        expect(service.consumeIdleWatchSignal()).toEqual({
            mouseIdleMs: 42_000,
            keyboardIdleMs: 42_000,
            source: 'fallback'
        });
        expect(console.error).toHaveBeenCalledTimes(1);
        expect(spawnMock).toHaveBeenCalledTimes(1);

        const child = createFakeChild();
        spawnMock.mockReturnValue(child);
        await vi.advanceTimersByTimeAsync(1_000);

        expect(spawnMock).toHaveBeenCalledTimes(2);
    });

    it('falls back and logs once when the child emits an error', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);

        const service = await loadService();
        service.startIdleSidecar();

        child.emit('error', new Error('spawn failed'));

        expect(service.consumeIdleWatchSignal().source).toBe('fallback');
        expect(console.error).toHaveBeenCalledTimes(1);
    });

    it('respawns after an unexpected exit, backed off by 1s', async () => {
        const firstChild = createFakeChild();
        spawnMock.mockReturnValueOnce(firstChild);

        const service = await loadService();
        service.startIdleSidecar();

        emitLine(firstChild.stdout, { mouseIdleMs: 1, keyboardIdleMs: 2 });
        await flush();

        const secondChild = createFakeChild();
        spawnMock.mockReturnValueOnce(secondChild);

        firstChild.emit('exit', 1, null);
        expect(service.consumeIdleWatchSignal().source).toBe('fallback');
        expect(spawnMock).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(999);
        expect(spawnMock).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(1);
        expect(spawnMock).toHaveBeenCalledTimes(2);
    });

    it('recovers and resets the retry count once the respawned sidecar reports again', async () => {
        const firstChild = createFakeChild();
        const secondChild = createFakeChild();
        spawnMock.mockReturnValueOnce(firstChild).mockReturnValueOnce(secondChild);

        const service = await loadService();
        service.startIdleSidecar();

        firstChild.emit('exit', 1, null);
        await vi.advanceTimersByTimeAsync(1_000);

        expect(spawnMock).toHaveBeenCalledTimes(2);
        expect(service.consumeIdleWatchSignal().source).toBe('fallback');

        emitLine(secondChild.stdout, { mouseIdleMs: 3, keyboardIdleMs: 4 });
        await flush();

        expect(service.consumeIdleWatchSignal()).toEqual({
            mouseIdleMs: 3,
            keyboardIdleMs: 4,
            source: 'sidecar'
        });
    });

    it('backs off with increasing delay across consecutive failures, then gives up', async () => {
        const children = [
            createFakeChild(),
            createFakeChild(),
            createFakeChild(),
            createFakeChild()
        ];
        spawnMock
            .mockReturnValueOnce(children[0])
            .mockReturnValueOnce(children[1])
            .mockReturnValueOnce(children[2])
            .mockReturnValueOnce(children[3]);

        const service = await loadService();
        service.startIdleSidecar();

        children[0].emit('exit', 1, null);
        await vi.advanceTimersByTimeAsync(1_000);
        expect(spawnMock).toHaveBeenCalledTimes(2);

        children[1].emit('exit', 1, null);
        await vi.advanceTimersByTimeAsync(1_999);
        expect(spawnMock).toHaveBeenCalledTimes(2);
        await vi.advanceTimersByTimeAsync(1);
        expect(spawnMock).toHaveBeenCalledTimes(3);

        children[2].emit('exit', 1, null);
        await vi.advanceTimersByTimeAsync(3_999);
        expect(spawnMock).toHaveBeenCalledTimes(3);
        await vi.advanceTimersByTimeAsync(1);
        expect(spawnMock).toHaveBeenCalledTimes(4);

        console.error.mockClear();
        children[3].emit('exit', 1, null);
        await vi.advanceTimersByTimeAsync(60_000);

        expect(spawnMock).toHaveBeenCalledTimes(4);
        expect(service.consumeIdleWatchSignal().source).toBe('fallback');
        expect(console.error).toHaveBeenCalledTimes(1);
    });

    it('does not schedule a respawn once stopIdleSidecar has been called', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);

        const service = await loadService();
        service.startIdleSidecar();
        service.stopIdleSidecar();
        child.emit('exit', null, 'SIGTERM');

        await vi.advanceTimersByTimeAsync(10_000);

        expect(spawnMock).toHaveBeenCalledTimes(1);
    });

    it('does not report a failure when stopIdleSidecar triggers the exit', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);

        const service = await loadService();
        service.startIdleSidecar();
        service.stopIdleSidecar();
        child.emit('exit', null, 'SIGTERM');

        expect(child.kill).toHaveBeenCalledTimes(1);
        expect(console.error).not.toHaveBeenCalled();
    });

    it('kills the running child on stop', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);

        const service = await loadService();
        service.startIdleSidecar();
        service.stopIdleSidecar();

        expect(child.kill).toHaveBeenCalledTimes(1);
    });

    describe('windowed minimum tracking', () => {
        it('returns the minimum idle value seen since the last read, not the latest', async () => {
            const child = createFakeChild();
            spawnMock.mockReturnValue(child);

            const service = await loadService();
            service.startIdleSidecar();

            emitLine(child.stdout, { mouseIdleMs: 1_000, keyboardIdleMs: 9_000 });
            await flush();
            emitLine(child.stdout, { mouseIdleMs: 5_000, keyboardIdleMs: 200 });
            await flush();
            emitLine(child.stdout, { mouseIdleMs: 10_000, keyboardIdleMs: 15_000 });
            await flush();

            expect(service.consumeIdleWatchSignal()).toEqual({
                mouseIdleMs: 1_000,
                keyboardIdleMs: 200,
                source: 'sidecar'
            });
        });

        it('resets the window once it has been read', async () => {
            const child = createFakeChild();
            spawnMock.mockReturnValue(child);

            const service = await loadService();
            service.startIdleSidecar();

            emitLine(child.stdout, { mouseIdleMs: 1_000, keyboardIdleMs: 1_000 });
            await flush();
            service.consumeIdleWatchSignal();

            emitLine(child.stdout, { mouseIdleMs: 7_000, keyboardIdleMs: 7_000 });
            await flush();

            expect(service.consumeIdleWatchSignal()).toEqual({
                mouseIdleMs: 7_000,
                keyboardIdleMs: 7_000,
                source: 'sidecar'
            });
        });

        it('falls back if read again before the sidecar emits a fresh line', async () => {
            const child = createFakeChild();
            spawnMock.mockReturnValue(child);

            const service = await loadService();
            service.startIdleSidecar();

            emitLine(child.stdout, { mouseIdleMs: 1_000, keyboardIdleMs: 1_000 });
            await flush();
            service.consumeIdleWatchSignal();

            expect(service.consumeIdleWatchSignal().source).toBe('fallback');
        });

        it('tracks the idle-watch and activity-sample windows independently', async () => {
            const child = createFakeChild();
            spawnMock.mockReturnValue(child);

            const service = await loadService();
            service.startIdleSidecar();

            emitLine(child.stdout, { mouseIdleMs: 2_000, keyboardIdleMs: 2_000 });
            await flush();

            expect(service.consumeIdleWatchSignal()).toEqual({
                mouseIdleMs: 2_000,
                keyboardIdleMs: 2_000,
                source: 'sidecar'
            });

            emitLine(child.stdout, { mouseIdleMs: 9_000, keyboardIdleMs: 9_000 });
            await flush();

            expect(service.consumeActivitySampleSignal()).toEqual({
                mouseIdleMs: 2_000,
                keyboardIdleMs: 2_000,
                source: 'sidecar'
            });
        });
    });

    describe('event counts', () => {
        async function startWithChild() {
            const child = createFakeChild();
            spawnMock.mockReturnValue(child);

            const service = await loadService();
            service.startIdleSidecar();

            return { child, service };
        }

        function emitCounters(child: FakeChild, keystrokes: number, mouseMovements: number) {
            emitLine(child.stdout, {
                mouseIdleMs: 0,
                keyboardIdleMs: 0,
                keystrokes,
                mouseMovements
            });
        }

        it('counts the events since the first reading, not the running total', async () => {
            const { child, service } = await startWithChild();

            emitCounters(child, 1_000, 50_000);
            emitCounters(child, 1_004, 50_030);
            emitCounters(child, 1_010, 50_100);
            await flush();

            expect(service.consumeEventCounts()).toEqual({ keystrokes: 10, mouseMovements: 100 });
        });

        it('starts from zero after the counts are consumed', async () => {
            const { child, service } = await startWithChild();

            emitCounters(child, 1_000, 50_000);
            emitCounters(child, 1_010, 50_100);
            await flush();
            service.consumeEventCounts();

            emitCounters(child, 1_010, 50_100);
            await flush();

            expect(service.consumeEventCounts()).toEqual({ keystrokes: 0, mouseMovements: 0 });
        });

        it('reports null when the sidecar sent no counts since the last read', async () => {
            const { child, service } = await startWithChild();

            emitLine(child.stdout, { mouseIdleMs: 0, keyboardIdleMs: 0 });
            await flush();

            expect(service.consumeEventCounts()).toBeNull();
        });

        it('never counts backwards when the system counter restarts', async () => {
            const { child, service } = await startWithChild();

            emitCounters(child, 1_000, 50_000);
            emitCounters(child, 3, 7);
            emitCounters(child, 5, 9);
            await flush();

            expect(service.consumeEventCounts()).toEqual({ keystrokes: 2, mouseMovements: 2 });
        });
    });

    describe('multiple owners', () => {
        it('shares one spawn between two owners', async () => {
            spawnMock.mockReturnValue(createFakeChild());

            const service = await loadService();
            service.startIdleSidecar('idle-watch');
            service.startIdleSidecar('track-reminder');

            expect(spawnMock).toHaveBeenCalledTimes(1);
        });

        it('keeps the child while another owner remains', async () => {
            const child = createFakeChild();
            spawnMock.mockReturnValue(child);

            const service = await loadService();
            service.startIdleSidecar('idle-watch');
            service.startIdleSidecar('track-reminder');
            service.stopIdleSidecar('idle-watch');

            expect(child.kill).not.toHaveBeenCalled();

            service.stopIdleSidecar('track-reminder');

            expect(child.kill).toHaveBeenCalledTimes(1);
        });

        it('schedules no respawn once the last owner stopped', async () => {
            const child = createFakeChild();
            spawnMock.mockReturnValue(child);

            const service = await loadService();
            service.startIdleSidecar('idle-watch');
            service.startIdleSidecar('track-reminder');
            service.stopIdleSidecar('idle-watch');
            service.stopIdleSidecar('track-reminder');
            child.emit('exit', null, 'SIGTERM');

            await vi.advanceTimersByTimeAsync(10_000);

            expect(spawnMock).toHaveBeenCalledTimes(1);
        });

        it('keeps a running child alive when the same owner starts again', async () => {
            const child = createFakeChild();
            spawnMock.mockReturnValue(child);

            const service = await loadService();
            service.startIdleSidecar('track-reminder');
            service.startIdleSidecar('track-reminder');

            expect(spawnMock).toHaveBeenCalledTimes(1);
            expect(child.kill).not.toHaveBeenCalled();
        });

        it('does not spawn twice when a second owner starts during a pending respawn', async () => {
            spawnMock.mockImplementation(() => {
                throw new Error('binary not found');
            });

            const service = await loadService();
            service.startIdleSidecar('idle-watch');
            service.startIdleSidecar('track-reminder');

            expect(spawnMock).toHaveBeenCalledTimes(1);

            await vi.advanceTimersByTimeAsync(1_000);

            expect(spawnMock).toHaveBeenCalledTimes(2);
        });

        it('keeps the reminder channel independent from the other channels', async () => {
            const child = createFakeChild();
            spawnMock.mockReturnValue(child);

            const service = await loadService();
            service.startIdleSidecar('track-reminder');

            emitLine(child.stdout, { mouseIdleMs: 700, keyboardIdleMs: 800 });
            await flush();

            expect(service.consumeTrackReminderSignal()).toEqual({
                mouseIdleMs: 700,
                keyboardIdleMs: 800,
                source: 'sidecar'
            });
            expect(service.consumeTrackReminderSignal().source).toBe('fallback');
            expect(service.consumeIdleWatchSignal().mouseIdleMs).toBe(700);
            expect(service.consumeActivitySampleSignal().mouseIdleMs).toBe(700);
        });

        it('drops idle-watch and activity readings taken before idle-watch joins', async () => {
            const child = createFakeChild();
            spawnMock.mockReturnValue(child);

            const service = await loadService();
            service.startIdleSidecar('track-reminder');

            emitLine(child.stdout, { mouseIdleMs: 100, keyboardIdleMs: 100 });
            await flush();

            service.startIdleSidecar('idle-watch');

            emitLine(child.stdout, { mouseIdleMs: 90_000, keyboardIdleMs: 90_000 });
            await flush();

            expect(service.consumeIdleWatchSignal().mouseIdleMs).toBe(90_000);
            expect(service.consumeActivitySampleSignal().mouseIdleMs).toBe(90_000);
            expect(service.consumeTrackReminderSignal().mouseIdleMs).toBe(100);
        });
    });

    describe('activity samples', () => {
        async function startWithChild() {
            const child = createFakeChild();
            spawnMock.mockReturnValue(child);

            const service = await loadService();
            service.startIdleSidecar();

            return { child, service };
        }

        function emitSample(child: FakeChild, overrides: Record<string, unknown> = {}) {
            emitLine(child.stdout, {
                mouseIdleMs: 0,
                keyboardIdleMs: 0,
                keystrokes: 100,
                mouseMovements: 2_000,
                clicks: 30,
                pointerX: 812.5,
                pointerY: 403,
                ...overrides
            });
        }

        it('delivers position and per-sample deltas, starting from zero', async () => {
            const { child, service } = await startWithChild();
            const listener = vi.fn();
            service.onActivitySample(listener);

            emitSample(child);
            emitSample(child, {
                keystrokes: 103,
                mouseMovements: 2_010,
                clicks: 31,
                pointerX: 900
            });
            await flush();

            expect(listener.mock.calls.map(([sample]) => ({ ...sample, at: 0 }))).toEqual([
                {
                    at: 0,
                    pointerX: 812.5,
                    pointerY: 403,
                    keystrokes: 0,
                    clicks: 0,
                    mouseMovements: 0
                },
                {
                    at: 0,
                    pointerX: 900,
                    pointerY: 403,
                    keystrokes: 3,
                    clicks: 1,
                    mouseMovements: 10
                }
            ]);
            expect(listener.mock.calls[0][0].at).toEqual(expect.any(Number));
        });

        it.each([
            ['an old sidecar without the new fields', { clicks: undefined, pointerX: undefined }],
            ['a non-finite position', { pointerX: 'NaN' }],
            ['a missing pointer', { pointerY: undefined }]
        ])('skips %s', async (_label, overrides) => {
            const { child, service } = await startWithChild();
            const listener = vi.fn();
            service.onActivitySample(listener);

            emitSample(child, overrides);
            await flush();

            expect(listener).not.toHaveBeenCalled();
        });

        it('keeps the existing counts and idle windows intact', async () => {
            const { child, service } = await startWithChild();
            service.onActivitySample(vi.fn());

            emitSample(child, { keystrokes: 1_000, mouseMovements: 50_000 });
            emitSample(child, { keystrokes: 1_010, mouseMovements: 50_100 });
            await flush();

            expect(service.consumeEventCounts()).toEqual({ keystrokes: 10, mouseMovements: 100 });
            expect(service.consumeIdleWatchSignal()).toMatchObject({ source: 'sidecar' });
        });

        it('stops delivering after unsubscribe', async () => {
            const { child, service } = await startWithChild();
            const listener = vi.fn();
            const unsubscribe = service.onActivitySample(listener);

            unsubscribe();
            emitSample(child);
            await flush();

            expect(listener).not.toHaveBeenCalled();
        });

        it('starts deltas from zero again after a respawn', async () => {
            const first = createFakeChild();
            const second = createFakeChild();
            spawnMock.mockReturnValueOnce(first).mockReturnValueOnce(second);

            const service = await loadService();
            service.startIdleSidecar();
            const listener = vi.fn();
            service.onActivitySample(listener);

            emitSample(first, { clicks: 10 });
            await flush();
            first.emit('exit', 1);
            await vi.advanceTimersByTimeAsync(1_000);
            emitSample(second, { clicks: 500 });
            await flush();

            expect(listener.mock.calls.map(([sample]) => sample.clicks)).toEqual([0, 0]);
        });
    });
});

describe('idle sidecar meeting detection', () => {
    beforeEach(() => {
        spawnMock.mockReset();
        getSystemIdleTime.mockReset();
        getSystemIdleTime.mockReturnValue(42);
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    async function started() {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);

        const service = await loadService();
        service.startIdleSidecar();

        return { child, service };
    }

    function pollLine(child: FakeChild, meetingApps?: unknown) {
        emitLine(child.stdout, { mouseIdleMs: 1, keyboardIdleMs: 1, meetingApps });
    }

    it('flags the minute with the app seen in most polls, then starts a new minute', async () => {
        const { child, service } = await started();

        for (let poll = 0; poll < 40; poll += 1) {
            pollLine(child, ['slack_huddle']);
        }

        for (let poll = 0; poll < 20; poll += 1) {
            pollLine(child, []);
        }

        await flush();

        expect(service.consumeMeetingApp()).toBe('slack_huddle');
        expect(service.consumeMeetingApp()).toBeNull();
    });

    it('flags nothing when the sidecar never reports a call', async () => {
        const { child, service } = await started();

        for (let poll = 0; poll < 30; poll += 1) {
            pollLine(child, []);
        }

        await flush();

        expect(service.consumeMeetingApp()).toBeNull();
    });

    it('reads a line from a sidecar that sends no meeting field as no call', async () => {
        const { child, service } = await started();

        pollLine(child);
        await flush();

        expect(service.consumeMeetingApp()).toBeNull();
        expect(service.isInMeeting()).toBe(false);
    });

    it('ignores an app it does not know', async () => {
        const { child, service } = await started();

        for (let poll = 0; poll < 30; poll += 1) {
            pollLine(child, ['Weekly sync - Q4 roadmap']);
        }

        await flush();

        expect(service.consumeMeetingApp()).toBeNull();
        expect(service.isInMeeting()).toBe(false);
    });

    it('is in a meeting while the latest poll sees a call and not once it stops', async () => {
        const { child, service } = await started();

        pollLine(child, ['zoom']);
        await flush();
        expect(service.isInMeeting()).toBe(true);

        pollLine(child, []);
        await flush();
        expect(service.isInMeeting()).toBe(false);
    });

    it('reports no meeting once the sidecar has failed, whatever it saw before', async () => {
        const { child, service } = await started();

        for (let poll = 0; poll < 30; poll += 1) {
            pollLine(child, ['zoom']);
        }

        await flush();
        child.emit('exit');

        expect(service.isInMeeting()).toBe(false);
        expect(service.consumeMeetingApp()).toBeNull();
    });
});
