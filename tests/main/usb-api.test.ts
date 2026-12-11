import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { postUsbEvent, postUsbFiles, USB_SEND_OUTCOME } from '@/main/services/usb/api';
import type { QueuedUsbEvent } from '@/main/types/usb';

const fetchMock = vi.fn();

function response(status: number, body: unknown = {}): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: '',
        json: async () => body
    } as unknown as Response;
}

function event(overrides: Partial<QueuedUsbEvent> = {}): QueuedUsbEvent {
    return {
        id: '8b0d3f6e-2a51-4a8e-9a3c-1f4c2b7d9e10',
        userId: 'member-1',
        organizationSlug: 'atlas labs',
        action: 'connected',
        occurredAt: '2026-10-05T17:03:12+00:00',
        deviceIdentifier: 'disk4s1',
        volumeName: 'KINGSTON',
        volumeUuid: null,
        vendor: 'Kingston',
        model: 'DataTraveler 3.0',
        vendorId: 2385,
        productId: 5718,
        capacityBytes: 31457280000,
        filesystem: 'exfat',
        fileSnapshotTotal: 2,
        fileSnapshotTruncated: false,
        delivered: false,
        uploadAttempts: 0,
        ...overrides
    };
}

function sentBody(): Record<string, unknown> {
    return JSON.parse(fetchMock.mock.calls[0][1].body as string);
}

describe('usb api', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('posts a connected event with its snapshot fields to the org-scoped path', async () => {
        fetchMock.mockResolvedValue(response(201));

        await postUsbEvent('token-123', event());

        expect(fetchMock.mock.calls[0][0]).toContain(
            '/api/organizations/atlas%20labs/usb-device-events'
        );
        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-123');
        expect(sentBody()).toEqual({
            client_event_id: '8b0d3f6e-2a51-4a8e-9a3c-1f4c2b7d9e10',
            action: 'connected',
            device_identifier: 'disk4s1',
            volume_name: 'KINGSTON',
            volume_uuid: null,
            vendor: 'Kingston',
            model: 'DataTraveler 3.0',
            vendor_id: 2385,
            product_id: 5718,
            capacity_bytes: 31457280000,
            filesystem: 'exfat',
            file_snapshot_total: 2,
            file_snapshot_truncated: false,
            occurred_at: '2026-10-05T17:03:12+00:00'
        });
    });

    it('omits the snapshot fields for a removed event', async () => {
        fetchMock.mockResolvedValue(response(201));

        await postUsbEvent(
            'token-123',
            event({ action: 'removed', fileSnapshotTotal: null, fileSnapshotTruncated: null })
        );

        expect(sentBody()).not.toHaveProperty('file_snapshot_total');
        expect(sentBody()).not.toHaveProperty('file_snapshot_truncated');
    });

    it('posts a files chunk under the encoded event id', async () => {
        fetchMock.mockResolvedValue(response(201));

        await postUsbFiles('token-123', 'atlas-labs', 'evt/1', [
            { parentPath: '/', name: 'Projects', isDirectory: true, sizeBytes: null },
            { parentPath: '/Projects', name: 'contract.pdf', isDirectory: false, sizeBytes: 482133 }
        ]);

        expect(fetchMock.mock.calls[0][0]).toContain(
            '/api/organizations/atlas-labs/usb-device-events/evt%2F1/files'
        );
        expect(sentBody()).toEqual({
            files: [
                { parent_path: '/', name: 'Projects', is_directory: true, size_bytes: null },
                {
                    parent_path: '/Projects',
                    name: 'contract.pdf',
                    is_directory: false,
                    size_bytes: 482133
                }
            ]
        });
    });

    it.each([
        [200, USB_SEND_OUTCOME.ACCEPTED],
        [201, USB_SEND_OUTCOME.ACCEPTED],
        [401, USB_SEND_OUTCOME.UNAUTHORIZED],
        [403, USB_SEND_OUTCOME.FORBIDDEN],
        [404, USB_SEND_OUTCOME.NOT_FOUND],
        [422, USB_SEND_OUTCOME.INVALID],
        [429, USB_SEND_OUTCOME.RETRYABLE],
        [500, USB_SEND_OUTCOME.RETRYABLE],
        [503, USB_SEND_OUTCOME.RETRYABLE]
    ])('maps HTTP %i to %s', async (status, outcome) => {
        fetchMock.mockResolvedValue(response(status, { event: {} }));

        await expect(postUsbEvent('token-123', event())).resolves.toBe(outcome);
        await expect(postUsbFiles('token-123', 'atlas-labs', 'evt-1', [])).resolves.toBe(outcome);
    });

    it('maps a network failure to retryable', async () => {
        fetchMock.mockRejectedValue(new Error('offline'));

        await expect(postUsbEvent('token-123', event())).resolves.toBe(USB_SEND_OUTCOME.RETRYABLE);
    });
});
