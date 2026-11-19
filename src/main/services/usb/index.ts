import { getActiveOrganizationSlug } from '@/main/services/active-organization';
import { toBackendTimestamp } from '@/main/services/api';
import { TrustedDate } from '@/main/services/clock';
import { isUsbMonitoringEnabled } from '@/main/services/monitoring-settings';
import { readSession } from '@/main/services/storage';
import { USB_ACTION } from '@/main/types/usb';
import type { MountedVolume, UsbMonitorEvent } from '@/main/types/usb';
import { isUsbMonitorRunning, startUsbMonitor, stopUsbMonitor } from './monitor';
import { discardFor, flushUsbQueue, persistConnected, persistRemoved } from './queue';
import type { NewUsbEvent } from './queue';
import { scanVolume } from './snapshot';

interface CaptureContext {
    userId: string;
    organizationSlug: string;
    occurredAt: string;
}

const mountedVolumes = new Map<string, MountedVolume>();
const capturesInFlight = new Map<string, Promise<void>>();
const scansInFlight = new Map<string, AbortController>();

const ABORT_REASON = {
    UNMOUNTED: 'unmounted',
    STOPPED: 'stopped'
} as const;

function captureContext(): CaptureContext | null {
    const session = readSession();
    const organizationSlug = getActiveOrganizationSlug();

    if (!session || !organizationSlug) {
        return null;
    }

    return {
        userId: session.userId,
        organizationSlug,
        occurredAt: toBackendTimestamp(new TrustedDate().toISOString())
    };
}

function toNewEvent(
    volume: MountedVolume,
    action: NewUsbEvent['action'],
    context: CaptureContext
): NewUsbEvent {
    return {
        userId: context.userId,
        organizationSlug: context.organizationSlug,
        action,
        occurredAt: context.occurredAt,
        deviceIdentifier: volume.deviceIdentifier,
        volumeName: volume.volumeName,
        volumeUuid: volume.volumeUuid,
        vendor: volume.vendor,
        model: volume.model,
        vendorId: volume.vendorId,
        productId: volume.productId,
        capacityBytes: volume.capacityBytes,
        filesystem: volume.filesystem,
        fileSnapshotTotal: null,
        fileSnapshotTruncated: null
    };
}

function flushInBackground(): void {
    void flushUsbQueue().catch((error: unknown) => {
        console.error('[usb] flush failed', error);
    });
}

async function captureConnected(volume: MountedVolume, context: CaptureContext): Promise<void> {
    const controller = new AbortController();

    scansInFlight.set(volume.deviceIdentifier, controller);

    const snapshot = await scanVolume(volume.volumePath, { signal: controller.signal }).finally(
        () => {
            if (scansInFlight.get(volume.deviceIdentifier) === controller) {
                scansInFlight.delete(volume.deviceIdentifier);
            }
        }
    );

    if (controller.signal.reason === ABORT_REASON.STOPPED) {
        return;
    }

    try {
        persistConnected(
            {
                ...toNewEvent(volume, USB_ACTION.CONNECTED, context),
                fileSnapshotTotal: snapshot.entries.length,
                fileSnapshotTruncated: snapshot.truncated
            },
            snapshot.entries
        );
    } catch (error) {
        console.error('[usb] failed to persist connected event', error);

        return;
    }

    flushInBackground();
}

async function captureRemoved(volume: MountedVolume, context: CaptureContext): Promise<void> {
    await capturesInFlight.get(volume.deviceIdentifier);

    try {
        persistRemoved(toNewEvent(volume, USB_ACTION.REMOVED, context));
    } catch (error) {
        console.error('[usb] failed to persist removed event', error);

        return;
    }

    flushInBackground();
}

function track(deviceIdentifier: string, capture: Promise<void>): void {
    capturesInFlight.set(deviceIdentifier, capture);

    void capture.finally(() => {
        if (capturesInFlight.get(deviceIdentifier) === capture) {
            capturesInFlight.delete(deviceIdentifier);
        }
    });
}

function handleMonitorEvent(event: UsbMonitorEvent): void {
    if (event.kind === 'ready') {
        return;
    }

    if (event.kind === 'mounted') {
        mountedVolumes.set(event.volume.deviceIdentifier, event.volume);

        if (event.initial) {
            return;
        }

        const context = captureContext();

        if (context) {
            track(event.volume.deviceIdentifier, captureConnected(event.volume, context));
        }

        return;
    }

    const volume = mountedVolumes.get(event.deviceIdentifier);

    if (!volume) {
        return;
    }

    mountedVolumes.delete(event.deviceIdentifier);
    scansInFlight.get(event.deviceIdentifier)?.abort(ABORT_REASON.UNMOUNTED);

    const context = captureContext();

    if (context) {
        track(event.deviceIdentifier, captureRemoved(volume, context));
    }
}

export function stopUsbMonitoring(): void {
    stopUsbMonitor();
    mountedVolumes.clear();

    for (const controller of scansInFlight.values()) {
        controller.abort(ABORT_REASON.STOPPED);
    }
}

export async function reconcileUsbMonitoring(): Promise<void> {
    const session = readSession();
    const slug = getActiveOrganizationSlug();
    const shouldRun =
        session !== null && slug !== null && isUsbMonitoringEnabled(session.userId, slug);

    if (shouldRun && !isUsbMonitorRunning()) {
        startUsbMonitor(handleMonitorEvent);

        return;
    }

    if (!shouldRun && isUsbMonitorRunning()) {
        stopUsbMonitoring();
    }
}

export async function applyUsbMonitoringSetting(): Promise<void> {
    const session = readSession();
    const slug = getActiveOrganizationSlug();

    if (session && slug && !isUsbMonitoringEnabled(session.userId, slug)) {
        discardFor(session.userId, slug);
    }

    await reconcileUsbMonitoring();
}
