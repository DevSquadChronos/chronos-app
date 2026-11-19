import { randomUUID } from 'node:crypto';
import { SYNC_FAILURE_KIND } from '@/contracts/sync';
import type { QueuedTimeReport } from '@/contracts/time-report';
import { TRACKING_STATUS } from '@/contracts/tracking';
import { TrustedDate } from '@/main/services/clock';
import { getDb } from '@/main/services/db';
import { intactRows, sealRow } from '@/main/services/integrity';
import { readSession } from '@/main/services/storage';
import { pauseAllSync } from '@/main/services/sync/account';
import { clearBackoff, isBackedOff, noteThrottled } from '@/main/services/sync/backoff';
import {
    isTimeReportQueuePaused,
    setTimeReportQueuePendingProvider
} from '@/main/services/sync/time-report-queue';
import { elapsedOfOpenPeriodMs, getTracking, isSessionSynced } from '@/main/services/tracking';
import type { TrackingSession } from '@/main/types/models';
import { uploadTimeReport } from './api';

const REPORT_INTERVAL_MS = 60_000;
const MAX_UPLOAD_ATTEMPTS = 10;

interface PendingTimeReportRow {
    id: string;
    client_session_id: string;
    organization_slug: string;
    task_id: number;
    user_id: string;
    captured_at: string;
    elapsed_ms: number;
    upload_attempts: number;
    integrity: string | null;
}

function rowToEntry(row: PendingTimeReportRow): QueuedTimeReport {
    return {
        id: row.id,
        clientSessionId: row.client_session_id,
        organizationSlug: row.organization_slug,
        taskId: row.task_id,
        userId: row.user_id,
        capturedAt: row.captured_at,
        elapsedMs: row.elapsed_ms,
        uploadAttempts: row.upload_attempts
    };
}

export function getQueue(): readonly QueuedTimeReport[] {
    const rows = getDb()
        .prepare('SELECT * FROM tracked_time_reports ORDER BY rowid ASC')
        .all() as unknown as PendingTimeReportRow[];

    return intactRows('tracked_time_reports', rows).map(rowToEntry);
}

setTimeReportQueuePendingProvider(() => getQueue().some((entry) => entry.uploadAttempts > 0));

function removeQueueEntry(id: string): void {
    getDb().prepare('DELETE FROM tracked_time_reports WHERE id = ?').run(id);
}

export function discardSessionEntries(clientSessionId: string): void {
    getDb()
        .prepare('DELETE FROM tracked_time_reports WHERE client_session_id = ?')
        .run(clientSessionId);
}

function incrementUploadAttempts(id: string, uploadAttempts: number): void {
    getDb()
        .prepare('UPDATE tracked_time_reports SET upload_attempts = ? WHERE id = ?')
        .run(uploadAttempts, id);
}

function persistReport(
    meta: Pick<
        QueuedTimeReport,
        'clientSessionId' | 'organizationSlug' | 'taskId' | 'userId' | 'capturedAt' | 'elapsedMs'
    >
): void {
    if (meta.elapsedMs <= 0) {
        return;
    }

    try {
        const id = randomUUID();
        const integrity = sealRow('tracked_time_reports', {
            id,
            client_session_id: meta.clientSessionId,
            organization_slug: meta.organizationSlug,
            task_id: meta.taskId,
            user_id: meta.userId,
            captured_at: meta.capturedAt,
            elapsed_ms: meta.elapsedMs
        });

        getDb()
            .prepare(
                `INSERT INTO tracked_time_reports (
                    id, client_session_id, organization_slug, task_id, user_id,
                    captured_at, elapsed_ms, upload_attempts, integrity
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
            )
            .run(
                id,
                meta.clientSessionId,
                meta.organizationSlug,
                meta.taskId,
                meta.userId,
                meta.capturedAt,
                meta.elapsedMs,
                integrity
            );
    } catch (error) {
        console.error('[time-report] failed to persist report', error);
    }
}

export async function retryQueuedUploads(): Promise<void> {
    const stored = readSession();
    const queue = getQueue();

    if (isTimeReportQueuePaused() || !stored || queue.length === 0) {
        return;
    }

    for (const entry of queue) {
        if (!isSessionSynced(entry.clientSessionId) || isBackedOff(entry.clientSessionId)) {
            continue;
        }

        const result = await uploadTimeReport(stored.token, entry);

        if (result.ok) {
            removeQueueEntry(entry.id);
            clearBackoff(entry.clientSessionId);
            continue;
        }

        if (result.errorKind === SYNC_FAILURE_KIND.ACCOUNT) {
            console.error('[time-report] account-level error, pausing sync', entry.id);
            pauseAllSync();
            break;
        }

        if (result.errorKind === SYNC_FAILURE_KIND.REJECTED) {
            console.error('[time-report] discarding rejected item', entry.id);
            removeQueueEntry(entry.id);
            continue;
        }

        if (result.errorKind === SYNC_FAILURE_KIND.THROTTLED) {
            noteThrottled(entry.clientSessionId);
            continue;
        }

        const uploadAttempts = entry.uploadAttempts + 1;

        console.error(
            '[time-report] upload failed, will retry',
            entry.id,
            'attempt',
            uploadAttempts,
            'errorKind:',
            result.errorKind
        );

        if (
            uploadAttempts >= MAX_UPLOAD_ATTEMPTS &&
            result.errorKind !== SYNC_FAILURE_KIND.SIGNATURE
        ) {
            console.error('[time-report] discarding after max upload attempts', entry.id);
            removeQueueEntry(entry.id);
            continue;
        }

        incrementUploadAttempts(entry.id, uploadAttempts);
    }
}

interface Cursor {
    clientSessionId: string;
    runningSinceMono: number;
    lastElapsedMs: number;
}

let cursor: Cursor | null = null;

function delta(session: TrackingSession): number {
    const elapsedNow = elapsedOfOpenPeriodMs(session);

    if (
        !cursor ||
        cursor.clientSessionId !== session.clientSessionId ||
        cursor.runningSinceMono !== session.runningSinceMono
    ) {
        cursor = {
            clientSessionId: session.clientSessionId,
            runningSinceMono: session.runningSinceMono ?? 0,
            lastElapsedMs: 0
        };
    }

    const value = elapsedNow - cursor.lastElapsedMs;
    cursor.lastElapsedMs = elapsedNow;

    return value;
}

function flushInterval(session: TrackingSession | null): void {
    if (!session) {
        return;
    }

    persistReport({
        clientSessionId: session.clientSessionId,
        organizationSlug: session.organizationSlug,
        taskId: session.taskId,
        userId: session.userId,
        capturedAt: new TrustedDate().toISOString(),
        elapsedMs: delta(session)
    });
}

function reportTick(): void {
    const session = getTracking();

    if (!session || session.status !== TRACKING_STATUS.RUNNING) {
        return;
    }

    flushInterval(session);
}

export function reportNow(): void {
    flushInterval(getTracking());
}

export function reportNowFor(session: TrackingSession): void {
    flushInterval(session);
}

let reportTimer: ReturnType<typeof setInterval> | null = null;

export function startTimeReportTimer(): void {
    stopTimeReportTimer();
    cursor = null;
    reportTimer = setInterval(reportTick, REPORT_INTERVAL_MS);
}

export function stopTimeReportTimer(): void {
    if (reportTimer !== null) {
        reportNow();
        clearInterval(reportTimer);
        reportTimer = null;
    }
}
