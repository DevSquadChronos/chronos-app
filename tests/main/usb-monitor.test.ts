import { EventEmitter } from 'node:events';
import { PassThrough, Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const spawnMock = vi.fn();

vi.mock('node:child_process', () => ({
    spawn: (...args: unknown[]) => spawnMock(...args)
}));

vi.mock('electron', () => ({
    app: { isPackaged: false },
    powerMonitor: { getSystemIdleTime: () => 0 }
}));

type FakeChild = EventEmitter & {
    stdin: PassThrough;
    stdout: Readable;
    stderr: Readable;
    kill: ReturnType<typeof vi.fn>;
};

function createFakeChild(): FakeChild {
    const child = new EventEmitter() as FakeChild;

    child.stdin = new PassThrough();
    child.stdout = new Readable({ read() {} });
    child.stderr = new Readable({ read() {} });
    child.kill = vi.fn();

    return child;
}

function emitLine(child: FakeChild, line: string): void {
    child.stdout.push(Buffer.from(`${line}\n`));
}

function flush(): Promise<void> {
    return new Promise((resolve) => setImmediate(resolve));
}

const MOUNTED = {
    type: 'mounted',
    initial: false,
    deviceIdentifier: 'disk4s1',
    volumePath: '/Volumes/KINGSTON',
    volumeName: 'KINGSTON',
    volumeUuid: null,
    vendor: 'Kingston',
    model: 'DataTraveler 3.0',
    vendorId: 2385,
    productId: 5718,
    capacityBytes: 31457280000,
    filesystem: 'exfat'
};

async function loadMonitor() {
    vi.resetModules();

    return import('@/main/services/usb/monitor');
}

describe('usb monitor', () => {
    let errorSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        spawnMock.mockReset();
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('spawns the sidecar in usb mode with a piped stdin', async () => {
        spawnMock.mockReturnValue(createFakeChild());

        const monitor = await loadMonitor();
        monitor.startUsbMonitor(vi.fn());

        expect(spawnMock).toHaveBeenCalledTimes(1);
        expect(spawnMock.mock.calls[0][1]).toEqual(['usb']);
        expect(spawnMock.mock.calls[0][2]).toMatchObject({ stdio: ['pipe', 'pipe', 'pipe'] });
        expect(monitor.isUsbMonitorRunning()).toBe(true);
    });

    it('turns mounted, unmounted and ready lines into monitor events', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);
        const listener = vi.fn();

        const monitor = await loadMonitor();
        monitor.startUsbMonitor(listener);

        emitLine(child, JSON.stringify({ ...MOUNTED, initial: true }));
        emitLine(child, JSON.stringify({ type: 'ready' }));
        emitLine(child, JSON.stringify({ type: 'unmounted', deviceIdentifier: 'disk4s1' }));
        await flush();

        expect(listener).toHaveBeenNthCalledWith(1, {
            kind: 'mounted',
            initial: true,
            volume: {
                deviceIdentifier: 'disk4s1',
                volumePath: '/Volumes/KINGSTON',
                volumeName: 'KINGSTON',
                volumeUuid: null,
                vendor: 'Kingston',
                model: 'DataTraveler 3.0',
                vendorId: 2385,
                productId: 5718,
                capacityBytes: 31457280000,
                filesystem: 'exfat'
            }
        });
        expect(listener).toHaveBeenNthCalledWith(2, { kind: 'ready' });
        expect(listener).toHaveBeenNthCalledWith(3, {
            kind: 'unmounted',
            deviceIdentifier: 'disk4s1'
        });
    });

    it('drops invalid lines without logging their content', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);
        const listener = vi.fn();

        const monitor = await loadMonitor();
        monitor.startUsbMonitor(listener);

        emitLine(child, 'SECRET-VOLUME not json');
        emitLine(
            child,
            JSON.stringify({ ...MOUNTED, volumeName: 'SECRET-VOLUME', vendorId: 70000 })
        );
        emitLine(child, JSON.stringify({ ...MOUNTED, volumePath: 'relative/SECRET-VOLUME' }));
        await flush();

        expect(listener).not.toHaveBeenCalled();
        expect(JSON.stringify(errorSpy.mock.calls)).not.toContain('SECRET-VOLUME');
    });

    it('respawns with backoff after an unexpected exit and gives up after three attempts', async () => {
        const children = [
            createFakeChild(),
            createFakeChild(),
            createFakeChild(),
            createFakeChild()
        ];
        children.forEach((child) => spawnMock.mockReturnValueOnce(child));

        const monitor = await loadMonitor();
        monitor.startUsbMonitor(vi.fn());

        children[0].emit('exit', 1);
        await vi.advanceTimersByTimeAsync(1_000);
        expect(spawnMock).toHaveBeenCalledTimes(2);

        children[1].emit('exit', 1);
        await vi.advanceTimersByTimeAsync(2_000);
        expect(spawnMock).toHaveBeenCalledTimes(3);

        children[2].emit('exit', 1);
        await vi.advanceTimersByTimeAsync(4_000);
        expect(spawnMock).toHaveBeenCalledTimes(4);

        children[3].emit('exit', 1);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(spawnMock).toHaveBeenCalledTimes(4);
        expect(monitor.isUsbMonitorRunning()).toBe(false);
    });

    it('closes stdin and kills the process on stop, without respawning', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);
        const endSpy = vi.spyOn(child.stdin, 'end');

        const monitor = await loadMonitor();
        monitor.startUsbMonitor(vi.fn());
        monitor.stopUsbMonitor();

        child.emit('exit', 0);
        await vi.advanceTimersByTimeAsync(10_000);

        expect(endSpy).toHaveBeenCalled();
        expect(child.kill).toHaveBeenCalled();
        expect(spawnMock).toHaveBeenCalledTimes(1);
        expect(monitor.isUsbMonitorRunning()).toBe(false);
    });

    it('does not spawn twice when started while already running', async () => {
        spawnMock.mockReturnValue(createFakeChild());

        const monitor = await loadMonitor();
        monitor.startUsbMonitor(vi.fn());
        monitor.startUsbMonitor(vi.fn());

        expect(spawnMock).toHaveBeenCalledTimes(1);
    });

    it('retries after a failed spawn and recovers once the sidecar starts', async () => {
        const recovered = createFakeChild();
        spawnMock
            .mockImplementationOnce(() => {
                throw new Error('spawn EACCES');
            })
            .mockReturnValueOnce(recovered);
        const listener = vi.fn();

        const monitor = await loadMonitor();
        monitor.startUsbMonitor(listener);

        expect(errorSpy).toHaveBeenCalledWith(
            '[usb-monitor] failed to spawn sidecar',
            expect.any(Error)
        );
        expect(monitor.isUsbMonitorRunning()).toBe(true);

        await vi.advanceTimersByTimeAsync(1_000);
        emitLine(recovered, JSON.stringify({ type: 'ready' }));
        await flush();

        expect(spawnMock).toHaveBeenCalledTimes(2);
        expect(listener).toHaveBeenCalledWith({ kind: 'ready' });
    });

    it('gives up after repeated failed spawns', async () => {
        spawnMock.mockImplementation(() => {
            throw new Error('spawn EACCES');
        });

        const monitor = await loadMonitor();
        monitor.startUsbMonitor(vi.fn());

        await vi.advanceTimersByTimeAsync(1_000 + 2_000 + 4_000);
        expect(spawnMock).toHaveBeenCalledTimes(4);

        await vi.advanceTimersByTimeAsync(60_000);
        expect(spawnMock).toHaveBeenCalledTimes(4);
        expect(monitor.isUsbMonitorRunning()).toBe(false);
    });

    it('stops cleanly when the sidecar never spawned', async () => {
        spawnMock.mockImplementation(() => {
            throw new Error('spawn EACCES');
        });

        const monitor = await loadMonitor();
        monitor.startUsbMonitor(vi.fn());
        monitor.stopUsbMonitor();
        await vi.advanceTimersByTimeAsync(10_000);

        expect(spawnMock).toHaveBeenCalledTimes(1);
        expect(monitor.isUsbMonitorRunning()).toBe(false);
    });

    it('cancels a pending respawn when stopped', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);

        const monitor = await loadMonitor();
        monitor.startUsbMonitor(vi.fn());
        child.emit('exit', 1);
        monitor.stopUsbMonitor();
        await vi.advanceTimersByTimeAsync(10_000);

        expect(spawnMock).toHaveBeenCalledTimes(1);
        expect(monitor.isUsbMonitorRunning()).toBe(false);
    });

    it('treats a sidecar error event like an unexpected exit', async () => {
        const children = [createFakeChild(), createFakeChild()];
        children.forEach((child) => spawnMock.mockReturnValueOnce(child));

        const monitor = await loadMonitor();
        monitor.startUsbMonitor(vi.fn());
        children[0].emit('error', new Error('kill EPIPE'));
        await vi.advanceTimersByTimeAsync(1_000);

        expect(errorSpy).toHaveBeenCalledWith(
            '[usb-monitor] sidecar stopped unexpectedly',
            expect.any(Error)
        );
        expect(spawnMock).toHaveBeenCalledTimes(2);
    });

    it('ignores late events from a sidecar that was already replaced', async () => {
        const children = [createFakeChild(), createFakeChild()];
        children.forEach((child) => spawnMock.mockReturnValueOnce(child));

        const monitor = await loadMonitor();
        monitor.startUsbMonitor(vi.fn());
        children[0].emit('exit', 1);
        await vi.advanceTimersByTimeAsync(1_000);
        children[0].emit('error', new Error('late'));
        children[0].emit('exit', 1);
        await vi.advanceTimersByTimeAsync(60_000);

        expect(spawnMock).toHaveBeenCalledTimes(2);
        expect(monitor.isUsbMonitorRunning()).toBe(true);
    });

    it('swallows stdin errors without restarting the sidecar', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);

        const monitor = await loadMonitor();
        monitor.startUsbMonitor(vi.fn());

        expect(() => child.stdin.emit('error', new Error('EPIPE'))).not.toThrow();
        await vi.advanceTimersByTimeAsync(10_000);

        expect(spawnMock).toHaveBeenCalledTimes(1);
        expect(monitor.isUsbMonitorRunning()).toBe(true);
    });
});
