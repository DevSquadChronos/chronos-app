import { randomUUID } from 'node:crypto';
import { getDb } from '@/main/services/db';
import { isUsbMonitoringEnabled } from '@/main/services/monitoring-settings';
import { readSession } from '@/main/services/storage';
import { pauseAllSync } from '@/main/services/sync/account';
import { isUsbQueuePaused } from '@/main/services/sync/usb-queue';
import type { QueuedUsbEvent, QueuedUsbFile, UsbAction, UsbFileEntry } from '@/main/types/usb';
import { postUsbEvent, postUsbFiles, USB_SEND_OUTCOME } from './api';
import type { UsbSendOutcome } from './api';

export type NewUsbEvent = Omit<QueuedUsbEvent, 'id' | 'delivered' | 'uploadAttempts'>;

const MAX_TEXT_LENGTH = 255;
const MAX_FILESYSTEM_LENGTH = 50;
const MAX_UINT16 = 65_535;
const FILES_PER_CHUNK = 500;

interface UsbEventRow {
    id: string;
    user_id: string;
    organization_slug: string;
    action: UsbAction;
    occurred_at: string;
    device_identifier: string;
    volume_name: string | null;
    volume_uuid: string | null;
    vendor: string | null;
    model: string | null;
    vendor_id: number | null;
    product_id: number | null;
    capacity_bytes: number | null;
    filesystem: string | null;
    file_snapshot_total: number | null;
    file_snapshot_truncated: number | null;
    delivered: number;
    upload_attempts: number;
}

interface UsbFileRow {
    id: number;
    event_id: string;
    parent_path: string;
    name: string;
    is_directory: number;
    size_bytes: number | null;
}

function text(value: string | null, maxLength = MAX_TEXT_LENGTH): string | null {
    const trimmed = value?.trim();

    return trimmed ? trimmed.slice(0, maxLength) : null;
}

function integerIn(value: number | null, max = Number.MAX_SAFE_INTEGER): number | null {
    return value !== null && Number.isInteger(value) && value >= 0 && value <= max ? value : null;
}

function rowToEvent(row: UsbEventRow): QueuedUsbEvent {
    return {
        id: row.id,
        userId: row.user_id,
        organizationSlug: row.organization_slug,
        action: row.action,
        occurredAt: row.occurred_at,
        deviceIdentifier: row.device_identifier,
        volumeName: row.volume_name,
        volumeUuid: row.volume_uuid,
        vendor: row.vendor,
        model: row.model,
        vendorId: row.vendor_id,
        productId: row.product_id,
        capacityBytes: row.capacity_bytes,
        filesystem: row.filesystem,
        fileSnapshotTotal: row.file_snapshot_total,
        fileSnapshotTruncated:
            row.file_snapshot_truncated === null ? null : row.file_snapshot_truncated === 1,
        delivered: row.delivered === 1,
        uploadAttempts: row.upload_attempts
    };
}

function insertEvent(event: NewUsbEvent): string {
    const id = randomUUID();
    const isConnected = event.action === 'connected';

    getDb()
        .prepare(
            `INSERT INTO usb_events (
                id, user_id, organization_slug, action, occurred_at, device_identifier,
                volume_name, volume_uuid, vendor, model, vendor_id, product_id,
                capacity_bytes, filesystem, file_snapshot_total, file_snapshot_truncated
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
            id,
            event.userId,
            event.organizationSlug,
            event.action,
            event.occurredAt,
            event.deviceIdentifier.slice(0, MAX_TEXT_LENGTH),
            text(event.volumeName),
            text(event.volumeUuid),
            text(event.vendor),
            text(event.model),
            integerIn(event.vendorId, MAX_UINT16),
            integerIn(event.productId, MAX_UINT16),
            integerIn(event.capacityBytes),
            text(event.filesystem, MAX_FILESYSTEM_LENGTH),
            isConnected ? (event.fileSnapshotTotal ?? 0) : null,
            isConnected ? (event.fileSnapshotTruncated ? 1 : 0) : null
        );

    return id;
}

function insertFiles(eventId: string, files: readonly UsbFileEntry[]): void {
    const statement = getDb().prepare(
        `INSERT INTO usb_volume_files (event_id, parent_path, name, is_directory, size_bytes)
            VALUES (?, ?, ?, ?, ?)`
    );

    for (const file of files) {
        statement.run(
            eventId,
            file.parentPath,
            file.name,
            file.isDirectory ? 1 : 0,
            file.isDirectory ? null : integerIn(file.sizeBytes)
        );
    }
}

export function persistConnected(event: NewUsbEvent, files: readonly UsbFileEntry[]): string {
    const db = getDb();

    db.exec('BEGIN');

    try {
        const id = insertEvent(event);

        insertFiles(id, files);
        db.exec('COMMIT');

        return id;
    } catch (error) {
        db.exec('ROLLBACK');

        throw error;
    }
}

export function persistRemoved(event: NewUsbEvent): string {
    return insertEvent(event);
}

export function listPendingEvents(): QueuedUsbEvent[] {
    const rows = getDb()
        .prepare('SELECT * FROM usb_events ORDER BY occurred_at ASC, rowid ASC')
        .all() as unknown as UsbEventRow[];

    return rows.map(rowToEvent);
}

export function countPendingEvents(userId: string): number {
    const row = getDb()
        .prepare('SELECT COUNT(*) AS count FROM usb_events WHERE user_id = ?')
        .get(userId) as { count: number };

    return row.count;
}

export function discardFor(userId: string, organizationSlug: string): void {
    getDb()
        .prepare(
            `DELETE FROM usb_volume_files WHERE event_id IN (
                SELECT id FROM usb_events WHERE user_id = ? AND organization_slug = ?
            )`
        )
        .run(userId, organizationSlug);
    getDb()
        .prepare('DELETE FROM usb_events WHERE user_id = ? AND organization_slug = ?')
        .run(userId, organizationSlug);
}

export function discardAll(): void {
    getDb().exec('DELETE FROM usb_volume_files; DELETE FROM usb_events;');
}

function deleteEvent(id: string): void {
    getDb().prepare('DELETE FROM usb_volume_files WHERE event_id = ?').run(id);
    getDb().prepare('DELETE FROM usb_events WHERE id = ?').run(id);
}

function hasPendingFiles(eventId: string): boolean {
    return (
        getDb()
            .prepare('SELECT 1 FROM usb_volume_files WHERE event_id = ? LIMIT 1')
            .get(eventId) !== undefined
    );
}

function nextFileChunk(eventId: string): QueuedUsbFile[] {
    const rows = getDb()
        .prepare('SELECT * FROM usb_volume_files WHERE event_id = ? ORDER BY id ASC LIMIT ?')
        .all(eventId, FILES_PER_CHUNK) as unknown as UsbFileRow[];

    return rows.map((row) => ({
        id: row.id,
        eventId: row.event_id,
        parentPath: row.parent_path,
        name: row.name,
        isDirectory: row.is_directory === 1,
        sizeBytes: row.size_bytes
    }));
}

function deleteFiles(chunk: readonly QueuedUsbFile[]): void {
    const statement = getDb().prepare('DELETE FROM usb_volume_files WHERE id = ?');

    for (const file of chunk) {
        statement.run(file.id);
    }
}

function markDelivered(id: string): void {
    getDb().prepare('UPDATE usb_events SET delivered = 1 WHERE id = ?').run(id);
}

function incrementUploadAttempts(event: QueuedUsbEvent): void {
    getDb()
        .prepare('UPDATE usb_events SET upload_attempts = ? WHERE id = ?')
        .run(event.uploadAttempts + 1, event.id);
}

const PASS_RESULT = {
    CONTINUE: 'continue',
    STOP: 'stop'
} as const;

type PassResult = (typeof PASS_RESULT)[keyof typeof PASS_RESULT];

function settleEvent(event: QueuedUsbEvent, outcome: UsbSendOutcome): PassResult {
    switch (outcome) {
        case USB_SEND_OUTCOME.ACCEPTED:
            if (hasPendingFiles(event.id)) {
                markDelivered(event.id);
            } else {
                deleteEvent(event.id);
            }

            return PASS_RESULT.CONTINUE;
        case USB_SEND_OUTCOME.UNAUTHORIZED:
            console.error('[usb] account-level error, pausing sync', event.id);
            pauseAllSync();

            return PASS_RESULT.STOP;
        case USB_SEND_OUTCOME.FORBIDDEN:
        case USB_SEND_OUTCOME.NOT_FOUND:
        case USB_SEND_OUTCOME.INVALID:
            console.error('[usb] dropping rejected event', event.id, outcome);
            deleteEvent(event.id);

            return PASS_RESULT.CONTINUE;
        case USB_SEND_OUTCOME.RETRYABLE:
            console.error('[usb] event upload failed, will retry', event.id);
            incrementUploadAttempts(event);

            return PASS_RESULT.STOP;
    }
}

const FILES_RESULT = {
    DONE: 'done',
    WAIT: 'wait',
    STOP: 'stop'
} as const;

type FilesResult = (typeof FILES_RESULT)[keyof typeof FILES_RESULT];

async function sendFiles(token: string, event: QueuedUsbEvent): Promise<FilesResult> {
    for (let chunk = nextFileChunk(event.id); chunk.length > 0; chunk = nextFileChunk(event.id)) {
        const outcome = await postUsbFiles(token, event.organizationSlug, event.id, chunk);

        switch (outcome) {
            case USB_SEND_OUTCOME.ACCEPTED:
                deleteFiles(chunk);
                break;
            case USB_SEND_OUTCOME.INVALID:
                console.error('[usb] dropping rejected file chunk', event.id);
                deleteFiles(chunk);
                break;
            case USB_SEND_OUTCOME.FORBIDDEN:
                console.error('[usb] dropping files of a forbidden event', event.id);

                return FILES_RESULT.DONE;
            case USB_SEND_OUTCOME.NOT_FOUND:
                return FILES_RESULT.WAIT;
            case USB_SEND_OUTCOME.UNAUTHORIZED:
                console.error('[usb] account-level error, pausing sync', event.id);
                pauseAllSync();

                return FILES_RESULT.STOP;
            case USB_SEND_OUTCOME.RETRYABLE:
                console.error('[usb] file chunk upload failed, will retry', event.id);

                return FILES_RESULT.STOP;
        }
    }

    return FILES_RESULT.DONE;
}

async function runPass(): Promise<void> {
    const session = readSession();

    if (isUsbQueuePaused() || !session) {
        return;
    }

    for (const event of listPendingEvents()) {
        if (event.userId !== session.userId) {
            continue;
        }

        if (!isUsbMonitoringEnabled(event.userId, event.organizationSlug)) {
            continue;
        }

        if (!event.delivered) {
            const outcome = await postUsbEvent(session.token, event);

            if (settleEvent(event, outcome) === PASS_RESULT.STOP) {
                return;
            }

            if (outcome !== USB_SEND_OUTCOME.ACCEPTED || !hasPendingFiles(event.id)) {
                continue;
            }
        }

        const result = await sendFiles(session.token, event);

        if (result === FILES_RESULT.DONE) {
            deleteEvent(event.id);
        }

        if (result === FILES_RESULT.STOP) {
            return;
        }
    }
}

let pass: Promise<void> | null = null;

export function flushUsbQueue(): Promise<void> {
    if (!pass) {
        pass = runPass().finally(() => {
            pass = null;
        });
    }

    return pass;
}
