import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MountedVolume, UsbMonitorEvent } from '@/main/types/usb';

const readSession = vi.fn();
const startUsbMonitor = vi.fn();
const stopUsbMonitor = vi.fn();
const isUsbMonitorRunning = vi.fn();
const persistConnected = vi.fn();
const persistRemoved = vi.fn();
const flushUsbQueue = vi.fn();
const scanVolume = vi.fn();
const isUsbMonitoringEnabled = vi.fn();
const discardFor = vi.fn();

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args)
}));

vi.mock('@/main/services/usb/monitor', () => ({
    startUsbMonitor: (...args: unknown[]) => startUsbMonitor(...args),
    stopUsbMonitor: (...args: unknown[]) => stopUsbMonitor(...args),
    isUsbMonitorRunning: (...args: unknown[]) => isUsbMonitorRunning(...args)
}));

vi.mock('@/main/services/monitoring-settings', () => ({
    isUsbMonitoringEnabled: (...args: unknown[]) => isUsbMonitoringEnabled(...args)
}));

vi.mock('@/main/services/usb/snapshot', () => ({
    scanVolume: (...args: unknown[]) => scanVolume(...args)
}));

vi.mock('@/main/services/usb/queue', () => ({
    persistConnected: (...args: unknown[]) => persistConnected(...args),
    persistRemoved: (...args: unknown[]) => persistRemoved(...args),
    flushUsbQueue: (...args: unknown[]) => flushUsbQueue(...args),
    discardFor: (...args: unknown[]) => discardFor(...args)
}));

function volume(overrides: Partial<MountedVolume> = {}): MountedVolume {
    return {
        deviceIdentifier: 'disk4s1',
        volumePath: '/Volumes/KINGSTON',
        volumeName: 'KINGSTON',
        volumeUuid: null,
        vendor: 'Kingston',
        model: 'DataTraveler 3.0',
        vendorId: 2385,
        productId: 5718,
        capacityBytes: 31457280000,
        filesystem: 'exfat',
        ...overrides
    };
}

function flush(): Promise<void> {
    return new Promise((resolve) => setImmediate(resolve));
}

async function loadService() {
    vi.resetModules();

    const { setActiveOrganizationSlug } = await import('@/main/services/active-organization');

    return {
        ...(await import('@/main/services/usb')),
        setActiveOrganization: setActiveOrganizationSlug
    };
}

async function startedService() {
    const service = await loadService();

    service.setActiveOrganization('atlas-labs');
    await service.reconcileUsbMonitoring();

    const listener = startUsbMonitor.mock.calls[0][0] as (event: UsbMonitorEvent) => void;

    return { service, listener };
}

describe('usb service', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        isUsbMonitorRunning.mockReturnValue(false);
        startUsbMonitor.mockImplementation(() => isUsbMonitorRunning.mockReturnValue(true));
        stopUsbMonitor.mockImplementation(() => isUsbMonitorRunning.mockReturnValue(false));
        flushUsbQueue.mockResolvedValue(undefined);
        scanVolume.mockResolvedValue({ entries: [], truncated: false });
        isUsbMonitoringEnabled.mockReturnValue(true);
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-10-05T17:03:12.456Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('reconcile', () => {
        it('starts the monitor once a session and an active organization exist', async () => {
            await startedService();

            expect(startUsbMonitor).toHaveBeenCalledTimes(1);
        });

        it('does not start without an active organization', async () => {
            const service = await loadService();

            await service.reconcileUsbMonitoring();

            expect(startUsbMonitor).not.toHaveBeenCalled();
        });

        it('does not start without a session', async () => {
            readSession.mockReturnValue(null);
            const service = await loadService();

            service.setActiveOrganization('atlas-labs');
            await service.reconcileUsbMonitoring();

            expect(startUsbMonitor).not.toHaveBeenCalled();
        });

        it('stops the monitor when the active organization is cleared', async () => {
            const { service } = await startedService();

            service.setActiveOrganization(null);
            await service.reconcileUsbMonitoring();

            expect(stopUsbMonitor).toHaveBeenCalled();
        });

        it('stops the monitor when the session is gone', async () => {
            const { service } = await startedService();

            readSession.mockReturnValue(null);
            await service.reconcileUsbMonitoring();

            expect(stopUsbMonitor).toHaveBeenCalled();
        });
    });

    describe('events', () => {
        it('keeps initial mounts as a baseline without reporting them', async () => {
            const { listener } = await startedService();

            listener({ kind: 'mounted', initial: true, volume: volume() });
            await flush();

            expect(persistConnected).not.toHaveBeenCalled();
        });

        it('reports the removal of a baseline volume', async () => {
            const { listener } = await startedService();

            listener({ kind: 'mounted', initial: true, volume: volume() });
            listener({ kind: 'unmounted', deviceIdentifier: 'disk4s1' });
            await flush();

            expect(persistRemoved).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: 'removed',
                    deviceIdentifier: 'disk4s1',
                    userId: 'member-1',
                    organizationSlug: 'atlas-labs'
                })
            );
        });

        it('persists a live mount as connected for the session user and active organization', async () => {
            const { listener } = await startedService();

            listener({ kind: 'mounted', initial: false, volume: volume() });
            await flush();

            expect(persistConnected).toHaveBeenCalledWith(
                expect.objectContaining({
                    userId: 'member-1',
                    organizationSlug: 'atlas-labs',
                    action: 'connected',
                    occurredAt: '2026-10-05T17:03:12+00:00',
                    deviceIdentifier: 'disk4s1',
                    volumeName: 'KINGSTON',
                    vendorId: 2385
                }),
                expect.any(Array)
            );
            expect(flushUsbQueue).toHaveBeenCalled();
        });

        it('never sends the mount path to the queue', async () => {
            const { listener } = await startedService();

            listener({ kind: 'mounted', initial: false, volume: volume() });
            await flush();

            expect(JSON.stringify(persistConnected.mock.calls[0][0])).not.toContain('/Volumes');
        });

        it('persists removed only after the connected capture of the same device', async () => {
            let release: () => void = () => undefined;
            persistConnected.mockImplementation(() => undefined);
            flushUsbQueue.mockImplementationOnce(
                () => new Promise<void>((resolve) => (release = resolve))
            );

            const { listener } = await startedService();
            const order: string[] = [];
            persistConnected.mockImplementation(() => order.push('connected'));
            persistRemoved.mockImplementation(() => order.push('removed'));

            listener({ kind: 'mounted', initial: false, volume: volume() });
            listener({ kind: 'unmounted', deviceIdentifier: 'disk4s1' });
            await flush();
            release();
            await flush();

            expect(order).toEqual(['connected', 'removed']);
        });

        it('ignores an unmount for an unknown or already removed device', async () => {
            const { listener } = await startedService();

            listener({ kind: 'unmounted', deviceIdentifier: 'disk9s1' });
            listener({ kind: 'mounted', initial: false, volume: volume() });
            listener({ kind: 'unmounted', deviceIdentifier: 'disk4s1' });
            listener({ kind: 'unmounted', deviceIdentifier: 'disk4s1' });
            await flush();
            await flush();

            expect(persistRemoved).toHaveBeenCalledTimes(1);
        });

        it('attributes later events to a newly selected organization', async () => {
            const { service, listener } = await startedService();

            listener({ kind: 'mounted', initial: false, volume: volume() });
            await flush();
            service.setActiveOrganization('orbit-works');
            listener({
                kind: 'mounted',
                initial: false,
                volume: volume({ deviceIdentifier: 'disk5s1' })
            });
            await flush();

            expect(persistConnected.mock.calls[0][0].organizationSlug).toBe('atlas-labs');
            expect(persistConnected.mock.calls[1][0].organizationSlug).toBe('orbit-works');
        });

        it('forgets the baseline when monitoring stops', async () => {
            const { service, listener } = await startedService();

            listener({ kind: 'mounted', initial: true, volume: volume() });
            service.stopUsbMonitoring();
            listener({ kind: 'unmounted', deviceIdentifier: 'disk4s1' });
            await flush();

            expect(stopUsbMonitor).toHaveBeenCalled();
            expect(persistRemoved).not.toHaveBeenCalled();
        });
    });

    describe('snapshot', () => {
        const ENTRIES = [
            { parentPath: '/', name: 'Projects', isDirectory: true, sizeBytes: null },
            { parentPath: '/Projects', name: 'a.pdf', isDirectory: false, sizeBytes: 9 }
        ];

        it('scans a live mount and stores the listing with its count and truncated flag', async () => {
            scanVolume.mockResolvedValue({ entries: ENTRIES, truncated: true });
            const { listener } = await startedService();

            listener({ kind: 'mounted', initial: false, volume: volume() });
            await flush();

            expect(scanVolume).toHaveBeenCalledWith(
                '/Volumes/KINGSTON',
                expect.objectContaining({ signal: expect.any(AbortSignal) })
            );
            expect(persistConnected).toHaveBeenCalledWith(
                expect.objectContaining({ fileSnapshotTotal: 2, fileSnapshotTruncated: true }),
                ENTRIES
            );
        });

        it('aborts the scan on unmount and persists what was gathered before removed', async () => {
            const order: string[] = [];
            let finishScan: (value: unknown) => void = () => undefined;
            scanVolume.mockImplementation(
                (_path: string, { signal }: { signal: AbortSignal }) =>
                    new Promise((resolve) => {
                        finishScan = resolve;
                        signal.addEventListener('abort', () =>
                            resolve({ entries: ENTRIES.slice(0, 1), truncated: true })
                        );
                    })
            );
            persistConnected.mockImplementation(() => order.push('connected'));
            persistRemoved.mockImplementation(() => order.push('removed'));
            const { listener } = await startedService();

            listener({ kind: 'mounted', initial: false, volume: volume() });
            listener({ kind: 'unmounted', deviceIdentifier: 'disk4s1' });
            await flush();
            await flush();
            finishScan({ entries: [], truncated: false });

            expect(order).toEqual(['connected', 'removed']);
            expect(persistConnected.mock.calls[0][0]).toMatchObject({ fileSnapshotTotal: 1 });
        });

        it('drops an in-flight capture when monitoring stops', async () => {
            scanVolume.mockImplementation(
                (_path: string, { signal }: { signal: AbortSignal }) =>
                    new Promise((resolve) =>
                        signal.addEventListener('abort', () =>
                            resolve({ entries: [], truncated: true })
                        )
                    )
            );
            const { service, listener } = await startedService();

            listener({ kind: 'mounted', initial: false, volume: volume() });
            await flush();
            service.stopUsbMonitoring();
            await flush();

            expect(persistConnected).not.toHaveBeenCalled();
        });

        it('never scans for a removed event', async () => {
            const { listener } = await startedService();

            listener({ kind: 'mounted', initial: true, volume: volume() });
            listener({ kind: 'unmounted', deviceIdentifier: 'disk4s1' });
            await flush();

            expect(scanVolume).not.toHaveBeenCalled();
        });
    });

    describe('missing context and failures', () => {
        let errorSpy: ReturnType<typeof vi.spyOn>;

        beforeEach(() => {
            errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        });

        afterEach(() => {
            errorSpy.mockRestore();
        });

        it('does not report a live mount without a session', async () => {
            const { listener } = await startedService();

            readSession.mockReturnValue(null);
            listener({ kind: 'mounted', initial: false, volume: volume() });
            await flush();

            expect(persistConnected).not.toHaveBeenCalled();
            expect(scanVolume).not.toHaveBeenCalled();
        });

        it('does not report a live mount without an active organization', async () => {
            const { service, listener } = await startedService();

            service.setActiveOrganization(null);
            listener({ kind: 'mounted', initial: false, volume: volume() });
            await flush();

            expect(persistConnected).not.toHaveBeenCalled();
            expect(scanVolume).not.toHaveBeenCalled();
        });

        it('does not report a removal without an active organization', async () => {
            const { service, listener } = await startedService();

            listener({ kind: 'mounted', initial: true, volume: volume() });
            service.setActiveOrganization(null);
            listener({ kind: 'unmounted', deviceIdentifier: 'disk4s1' });
            await flush();

            expect(persistRemoved).not.toHaveBeenCalled();
        });

        it('ignores the sidecar ready signal', async () => {
            const { listener } = await startedService();

            listener({ kind: 'ready' });
            await flush();

            expect(persistConnected).not.toHaveBeenCalled();
            expect(persistRemoved).not.toHaveBeenCalled();
            expect(scanVolume).not.toHaveBeenCalled();
        });

        it('logs a failed flush without losing the queued connected event', async () => {
            flushUsbQueue.mockRejectedValueOnce(new Error('network down'));
            const { listener } = await startedService();

            listener({ kind: 'mounted', initial: false, volume: volume() });
            await flush();
            await flush();

            expect(persistConnected).toHaveBeenCalledTimes(1);
            expect(errorSpy).toHaveBeenCalledWith('[usb] flush failed', expect.any(Error));
        });

        it('logs a failed connected write and does not flush', async () => {
            persistConnected.mockImplementationOnce(() => {
                throw new Error('SQLITE_FULL');
            });
            const { listener } = await startedService();

            listener({ kind: 'mounted', initial: false, volume: volume() });
            await flush();

            expect(errorSpy).toHaveBeenCalledWith(
                '[usb] failed to persist connected event',
                expect.any(Error)
            );
            expect(flushUsbQueue).not.toHaveBeenCalled();
        });

        it('logs a failed removed write and does not flush', async () => {
            persistRemoved.mockImplementationOnce(() => {
                throw new Error('SQLITE_FULL');
            });
            const { listener } = await startedService();

            listener({ kind: 'mounted', initial: true, volume: volume() });
            listener({ kind: 'unmounted', deviceIdentifier: 'disk4s1' });
            await flush();

            expect(errorSpy).toHaveBeenCalledWith(
                '[usb] failed to persist removed event',
                expect.any(Error)
            );
            expect(flushUsbQueue).not.toHaveBeenCalled();
        });
    });

    describe('setting', () => {
        it('does not start when the setting is off', async () => {
            isUsbMonitoringEnabled.mockReturnValue(false);
            const service = await loadService();

            service.setActiveOrganization('atlas-labs');
            await service.reconcileUsbMonitoring();

            expect(isUsbMonitoringEnabled).toHaveBeenCalledWith('member-1', 'atlas-labs');
            expect(startUsbMonitor).not.toHaveBeenCalled();
        });

        it('stops the monitor and drops pending data when the setting turns off', async () => {
            const { service } = await startedService();

            isUsbMonitoringEnabled.mockReturnValue(false);
            await service.applyUsbMonitoringSetting();

            expect(stopUsbMonitor).toHaveBeenCalled();
            expect(discardFor).toHaveBeenCalledWith('member-1', 'atlas-labs');
        });

        it('restarts with a fresh baseline when the setting turns back on', async () => {
            const { service, listener } = await startedService();

            listener({ kind: 'mounted', initial: true, volume: volume() });
            isUsbMonitoringEnabled.mockReturnValue(false);
            await service.applyUsbMonitoringSetting();
            isUsbMonitoringEnabled.mockReturnValue(true);
            await service.applyUsbMonitoringSetting();

            expect(startUsbMonitor).toHaveBeenCalledTimes(2);

            const restarted = startUsbMonitor.mock.calls[1][0] as (event: UsbMonitorEvent) => void;
            restarted({ kind: 'mounted', initial: true, volume: volume() });
            await flush();

            expect(persistConnected).not.toHaveBeenCalled();
        });

        it('only reconciles without a session or organization', async () => {
            const service = await loadService();

            await service.applyUsbMonitoringSetting();

            expect(discardFor).not.toHaveBeenCalled();
            expect(startUsbMonitor).not.toHaveBeenCalled();
        });
    });
});
