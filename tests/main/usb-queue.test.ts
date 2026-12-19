import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { USB_MIGRATION } from '@/main/database/migrations/usb';
import type { UsbFileEntry } from '@/main/types/usb';

let db: DatabaseSync;
const readSession = vi.fn();
const postUsbEvent = vi.fn();
const postUsbFiles = vi.fn();
const pauseAllSync = vi.fn();
const isUsbMonitoringEnabled = vi.fn();

vi.mock('@/main/services/db', () => ({
    getDb: () => db
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args)
}));

vi.mock('@/main/services/sync/account', () => ({
    pauseAllSync: (...args: unknown[]) => pauseAllSync(...args)
}));

vi.mock('@/main/services/monitoring-settings', () => ({
    isUsbMonitoringEnabled: (...args: unknown[]) => isUsbMonitoringEnabled(...args)
}));

vi.mock('@/main/services/usb/api', () => ({
    USB_SEND_OUTCOME: {
        ACCEPTED: 'accepted',
        UNAUTHORIZED: 'unauthorized',
        FORBIDDEN: 'forbidden',
        NOT_FOUND: 'not-found',
        INVALID: 'invalid',
        RETRYABLE: 'retryable'
    },
    postUsbEvent: (...args: unknown[]) => postUsbEvent(...args),
    postUsbFiles: (...args: unknown[]) => postUsbFiles(...args)
}));

async function loadQueue() {
    vi.resetModules();

    return import('@/main/services/usb/queue');
}

function newEvent(overrides: Record<string, unknown> = {}) {
    return {
        userId: 'member-1',
        organizationSlug: 'atlas-labs',
        action: 'connected' as const,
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
        fileSnapshotTotal: 0,
        fileSnapshotTruncated: false,
        ...overrides
    };
}

function files(count: number): UsbFileEntry[] {
    return Array.from({ length: count }, (_, index) => ({
        parentPath: '/',
        name: `file-${index}.txt`,
        isDirectory: false,
        sizeBytes: index
    }));
}

function eventCount(): number {
    return (db.prepare('SELECT COUNT(*) AS count FROM usb_events').get() as { count: number })
        .count;
}

function fileCount(): number {
    return (db.prepare('SELECT COUNT(*) AS count FROM usb_volume_files').get() as { count: number })
        .count;
}

describe('usb queue', () => {
    beforeEach(() => {
        db = new DatabaseSync(':memory:');

        for (const statement of USB_MIGRATION) {
            db.exec(statement);
        }

        vi.clearAllMocks();
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        postUsbEvent.mockResolvedValue('accepted');
        postUsbFiles.mockResolvedValue('accepted');
        isUsbMonitoringEnabled.mockReturnValue(true);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    describe('persistence', () => {
        it('normalizes text and out-of-range numbers before storing', async () => {
            const queue = await loadQueue();

            queue.persistConnected(
                newEvent({
                    volumeName: '   ',
                    vendor: `  ${'v'.repeat(300)}  `,
                    vendorId: 70000,
                    capacityBytes: -1,
                    filesystem: 'x'.repeat(80)
                }),
                []
            );

            const [event] = queue.listPendingEvents();

            expect(event.volumeName).toBeNull();
            expect(event.vendor).toHaveLength(255);
            expect(event.vendorId).toBeNull();
            expect(event.capacityBytes).toBeNull();
            expect(event.filesystem).toHaveLength(50);
        });

        it('stores no snapshot fields on a removed event', async () => {
            const queue = await loadQueue();

            queue.persistRemoved(
                newEvent({ action: 'removed', fileSnapshotTotal: 5, fileSnapshotTruncated: true })
            );

            const [event] = queue.listPendingEvents();

            expect(event.fileSnapshotTotal).toBeNull();
            expect(event.fileSnapshotTruncated).toBeNull();
        });

        it('stores a connected event and its files together', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent({ fileSnapshotTotal: 3 }), files(3));

            expect(eventCount()).toBe(1);
            expect(fileCount()).toBe(3);
            expect(queue.countPendingEvents('member-1')).toBe(1);
        });

        it("leaves another member's events out of the count (DTT-360)", async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent(), files(1));
            queue.persistConnected(newEvent({ userId: 'member-2' }), files(1));

            expect(queue.countPendingEvents('member-1')).toBe(1);
            expect(queue.countPendingEvents('member-3')).toBe(0);
        });

        it('discards everything', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent(), files(2));
            queue.discardAll();

            expect(eventCount()).toBe(0);
            expect(fileCount()).toBe(0);
        });
    });

    describe('flush', () => {
        it('sends events oldest first and removes them once accepted', async () => {
            const queue = await loadQueue();

            queue.persistRemoved(
                newEvent({ action: 'removed', occurredAt: '2026-10-05T17:05:00+00:00' })
            );
            queue.persistConnected(newEvent({ occurredAt: '2026-10-05T17:03:00+00:00' }), []);

            await queue.flushUsbQueue();

            expect(postUsbEvent.mock.calls.map((call) => call[1].action)).toEqual([
                'connected',
                'removed'
            ]);
            expect(eventCount()).toBe(0);
        });

        it('stops the pass on a retryable failure so later events keep their order', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent({ occurredAt: '2026-10-05T17:03:00+00:00' }), []);
            queue.persistRemoved(
                newEvent({ action: 'removed', occurredAt: '2026-10-05T17:05:00+00:00' })
            );
            postUsbEvent.mockResolvedValueOnce('retryable');

            await queue.flushUsbQueue();

            expect(postUsbEvent).toHaveBeenCalledTimes(1);
            expect(queue.listPendingEvents()[0].uploadAttempts).toBe(1);
            expect(eventCount()).toBe(2);
        });

        it('pauses all sync and stops on unauthorized', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent(), []);
            queue.persistRemoved(newEvent({ action: 'removed' }));
            postUsbEvent.mockResolvedValueOnce('unauthorized');

            await queue.flushUsbQueue();

            expect(pauseAllSync).toHaveBeenCalledTimes(1);
            expect(postUsbEvent).toHaveBeenCalledTimes(1);
            expect(eventCount()).toBe(2);
        });

        it.each(['forbidden', 'not-found', 'invalid'])(
            'drops the event and its files on %s, keeps going and never pauses other sync',
            async (outcome) => {
                const queue = await loadQueue();

                queue.persistConnected(
                    newEvent({ occurredAt: '2026-10-05T17:03:00+00:00', fileSnapshotTotal: 2 }),
                    files(2)
                );
                queue.persistRemoved(
                    newEvent({ action: 'removed', occurredAt: '2026-10-05T17:05:00+00:00' })
                );
                postUsbEvent.mockResolvedValueOnce(outcome);

                await queue.flushUsbQueue();

                expect(postUsbEvent).toHaveBeenCalledTimes(2);
                expect(eventCount()).toBe(0);
                expect(fileCount()).toBe(0);
                expect(pauseAllSync).not.toHaveBeenCalled();
            }
        );

        it('never sends rows captured for another member', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent({ userId: 'member-2' }), []);

            await queue.flushUsbQueue();

            expect(postUsbEvent).not.toHaveBeenCalled();
            expect(eventCount()).toBe(1);
        });

        it('does nothing without a session', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent(), []);
            readSession.mockReturnValue(null);

            await queue.flushUsbQueue();

            expect(postUsbEvent).not.toHaveBeenCalled();
        });

        it('does nothing while the queue is paused for an account reason', async () => {
            const queue = await loadQueue();
            const { pauseAccountSync } = await import('@/main/services/sync/usb-queue');

            queue.persistConnected(newEvent(), []);
            pauseAccountSync();

            await queue.flushUsbQueue();

            expect(postUsbEvent).not.toHaveBeenCalled();
        });

        it('runs a single pass when called concurrently', async () => {
            const queue = await loadQueue();
            let release: () => void = () => undefined;

            queue.persistConnected(newEvent(), []);
            postUsbEvent.mockImplementationOnce(
                () => new Promise((resolve) => (release = () => resolve('accepted')))
            );

            const first = queue.flushUsbQueue();
            const second = queue.flushUsbQueue();
            release();
            await Promise.all([first, second]);

            expect(postUsbEvent).toHaveBeenCalledTimes(1);
        });
    });

    describe('file chunks', () => {
        it('sends files after the event, in chunks of 500 by insertion order, then removes the event', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent({ fileSnapshotTotal: 1200 }), files(1200));

            await queue.flushUsbQueue();

            const chunks = postUsbFiles.mock.calls.map((call) => call[3]);

            expect(postUsbEvent.mock.invocationCallOrder[0]).toBeLessThan(
                postUsbFiles.mock.invocationCallOrder[0]
            );
            expect(chunks.map((chunk) => chunk.length)).toEqual([500, 500, 200]);
            expect(chunks[0][0].name).toBe('file-0.txt');
            expect(chunks[2][199].name).toBe('file-1199.txt');
            expect(postUsbFiles.mock.calls[0].slice(0, 3)).toEqual([
                'token-123',
                'atlas-labs',
                queue.listPendingEvents()[0]?.id ?? expect.any(String)
            ]);
            expect(eventCount()).toBe(0);
            expect(fileCount()).toBe(0);
        });

        it('does not resend a delivered event, only its remaining files', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent(), files(600));
            postUsbFiles.mockResolvedValueOnce('accepted').mockResolvedValueOnce('retryable');

            await queue.flushUsbQueue();
            expect(fileCount()).toBe(100);

            await queue.flushUsbQueue();

            expect(postUsbEvent).toHaveBeenCalledTimes(1);
            expect(postUsbFiles).toHaveBeenCalledTimes(3);
            expect(eventCount()).toBe(0);
        });

        it('keeps the chunk when the server does not know the event yet, and moves to the next event', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent({ occurredAt: '2026-10-05T17:03:00+00:00' }), files(2));
            queue.persistRemoved(
                newEvent({ action: 'removed', occurredAt: '2026-10-05T17:05:00+00:00' })
            );
            postUsbFiles.mockResolvedValueOnce('not-found');

            await queue.flushUsbQueue();

            expect(postUsbEvent).toHaveBeenCalledTimes(2);
            expect(fileCount()).toBe(2);
            expect(eventCount()).toBe(1);
        });

        it('drops only the rejected chunk on invalid', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent(), files(700));
            postUsbFiles.mockResolvedValueOnce('invalid');

            await queue.flushUsbQueue();

            expect(postUsbFiles).toHaveBeenCalledTimes(2);
            expect(fileCount()).toBe(0);
            expect(eventCount()).toBe(0);
        });

        it('drops the remaining files of the event on forbidden', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent(), files(700));
            postUsbFiles.mockResolvedValueOnce('forbidden');

            await queue.flushUsbQueue();

            expect(postUsbFiles).toHaveBeenCalledTimes(1);
            expect(fileCount()).toBe(0);
            expect(eventCount()).toBe(0);
            expect(pauseAllSync).not.toHaveBeenCalled();
        });

        it('pauses all sync and stops on unauthorized', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent(), files(2));
            postUsbFiles.mockResolvedValueOnce('unauthorized');

            await queue.flushUsbQueue();

            expect(pauseAllSync).toHaveBeenCalledTimes(1);
            expect(fileCount()).toBe(2);
        });
    });

    describe('setting off', () => {
        it('discards the rows of one member and organization only', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent(), files(3));
            queue.persistConnected(newEvent({ organizationSlug: 'orbit-works' }), files(1));
            queue.discardFor('member-1', 'atlas-labs');

            expect(queue.listPendingEvents().map((event) => event.organizationSlug)).toEqual([
                'orbit-works'
            ]);
            expect(fileCount()).toBe(1);
        });

        it('does not send rows whose organization has USB monitoring off', async () => {
            const queue = await loadQueue();

            queue.persistConnected(newEvent(), []);
            isUsbMonitoringEnabled.mockReturnValue(false);

            await queue.flushUsbQueue();

            expect(postUsbEvent).not.toHaveBeenCalled();
        });
    });
});
