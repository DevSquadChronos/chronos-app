export const USB_ACTION = {
    CONNECTED: 'connected',
    REMOVED: 'removed'
} as const;

export type UsbAction = (typeof USB_ACTION)[keyof typeof USB_ACTION];

export interface MountedVolume {
    deviceIdentifier: string;
    volumePath: string;
    volumeName: string | null;
    volumeUuid: string | null;
    vendor: string | null;
    model: string | null;
    vendorId: number | null;
    productId: number | null;
    capacityBytes: number | null;
    filesystem: string | null;
}

export type UsbMonitorEvent =
    | { kind: 'ready' }
    | { kind: 'mounted'; initial: boolean; volume: MountedVolume }
    | { kind: 'unmounted'; deviceIdentifier: string };

export interface UsbFileEntry {
    parentPath: string;
    name: string;
    isDirectory: boolean;
    sizeBytes: number | null;
}

export interface UsbSnapshot {
    entries: UsbFileEntry[];
    truncated: boolean;
}

export interface QueuedUsbEvent {
    id: string;
    userId: string;
    organizationSlug: string;
    action: UsbAction;
    occurredAt: string;
    deviceIdentifier: string;
    volumeName: string | null;
    volumeUuid: string | null;
    vendor: string | null;
    model: string | null;
    vendorId: number | null;
    productId: number | null;
    capacityBytes: number | null;
    filesystem: string | null;
    fileSnapshotTotal: number | null;
    fileSnapshotTruncated: boolean | null;
    delivered: boolean;
    uploadAttempts: number;
}

export interface QueuedUsbFile extends UsbFileEntry {
    id: number;
    eventId: string;
}
