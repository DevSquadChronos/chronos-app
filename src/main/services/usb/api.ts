import { HTTP_STATUS } from '@/main/constants/http-status';
import { api, organizationPath } from '@/main/services/api';
import type { BackendResult } from '@/main/types/global';
import { USB_ACTION } from '@/main/types/usb';
import type { QueuedUsbEvent, UsbFileEntry } from '@/main/types/usb';

export const USB_SEND_OUTCOME = {
    ACCEPTED: 'accepted',
    UNAUTHORIZED: 'unauthorized',
    FORBIDDEN: 'forbidden',
    NOT_FOUND: 'not-found',
    INVALID: 'invalid',
    RETRYABLE: 'retryable'
} as const;

export type UsbSendOutcome = (typeof USB_SEND_OUTCOME)[keyof typeof USB_SEND_OUTCOME];

const OUTCOME_BY_STATUS: Record<number, UsbSendOutcome> = {
    [HTTP_STATUS.UNAUTHORIZED]: USB_SEND_OUTCOME.UNAUTHORIZED,
    [HTTP_STATUS.FORBIDDEN]: USB_SEND_OUTCOME.FORBIDDEN,
    [HTTP_STATUS.NOT_FOUND]: USB_SEND_OUTCOME.NOT_FOUND,
    [HTTP_STATUS.UNPROCESSABLE_ENTITY]: USB_SEND_OUTCOME.INVALID
};

function toOutcome(result: BackendResult<unknown>): UsbSendOutcome {
    if (result.kind === 'success') {
        return USB_SEND_OUTCOME.ACCEPTED;
    }

    if (result.kind === 'network-error') {
        return USB_SEND_OUTCOME.RETRYABLE;
    }

    return OUTCOME_BY_STATUS[result.status] ?? USB_SEND_OUTCOME.RETRYABLE;
}

function eventBody(event: QueuedUsbEvent): Record<string, unknown> {
    const body: Record<string, unknown> = {
        client_event_id: event.id,
        action: event.action,
        device_identifier: event.deviceIdentifier,
        volume_name: event.volumeName,
        volume_uuid: event.volumeUuid,
        vendor: event.vendor,
        model: event.model,
        vendor_id: event.vendorId,
        product_id: event.productId,
        capacity_bytes: event.capacityBytes,
        filesystem: event.filesystem,
        occurred_at: event.occurredAt
    };

    if (event.action === USB_ACTION.CONNECTED) {
        body.file_snapshot_total = event.fileSnapshotTotal;
        body.file_snapshot_truncated = event.fileSnapshotTruncated ?? false;
    }

    return body;
}

export async function postUsbEvent(token: string, event: QueuedUsbEvent): Promise<UsbSendOutcome> {
    const result = await api.post(organizationPath(event.organizationSlug, '/usb-device-events'), {
        token,
        body: eventBody(event)
    });

    return toOutcome(result);
}

export async function postUsbFiles(
    token: string,
    organizationSlug: string,
    eventId: string,
    files: readonly UsbFileEntry[]
): Promise<UsbSendOutcome> {
    const result = await api.post(
        organizationPath(
            organizationSlug,
            `/usb-device-events/${encodeURIComponent(eventId)}/files`
        ),
        {
            token,
            body: {
                files: files.map((file) => ({
                    parent_path: file.parentPath,
                    name: file.name,
                    is_directory: file.isDirectory,
                    size_bytes: file.sizeBytes
                }))
            }
        }
    );

    return toOutcome(result);
}
