import { randomUUID } from 'node:crypto';
import type { MeetingApp, QueuedActivityReport } from '@/contracts/activity';
import { SYNC_FAILURE_KIND } from '@/contracts/sync';
import { TRACKING_STATUS } from '@/contracts/tracking';
import {
    startActivitySampling,
    stopActivitySampling,
    takeIntervalActivity,
    hasFullSample
} from '@/main/services/activity';
import { TrustedDate } from '@/main/services/clock';
import { getDb } from '@/main/services/db';
import { intactRows, sealRow } from '@/main/services/integrity';
import { readSession } from '@/main/services/storage';
import { pauseAllSync } from '@/main/services/sync/account';
import {
    isActivityQueuePaused,
    setActivityQueuePendingProvider
} from '@/main/services/sync/activity-queue';
import { clearBackoff, isBackedOff, noteThrottled } from '@/main/services/sync/backoff';
import { getTracking, isSessionSynced } from '@/main/services/tracking';
import type { TrackingSession } from '@/main/types/models';
import { uploadActivityReport } from './api';

const REPORT_INTERVAL_MS = 60_000;

interface PendingActivityRow {
    id: string;
    client_session_id: string;
    organization_slug: string;
    task_id: number;
    user_id: string;
    captured_at: string;
    mouse_activity_percent: number;
    keyboard_activity_percent: number;
    keystrokes: number | null;
    mouse_movements: number | null;
    meeting_app: MeetingApp | null;
    upload_attempts: number;
    integrity: string | null;
}

function rowToEntry(row: PendingActivityRow): QueuedActivityReport {
    return {
        id: row.id,
        clientSessionId: row.client_session_id,
        organizationSlug: row.organization_slug,
        taskId: row.task_id,
        userId: row.user_id,
        capturedAt: row.captured_at,
        mouseActivityPercent: row.mouse_activity_percent,
        keyboardActivityPercent: row.keyboard_activity_percent,
        keystrokes: row.keystrokes,
        mouseMovements: row.mouse_movements,
        meetingApp: row.meeting_app,
        uploadAttempts: row.upload_attempts
    };
}

export function getQueue(): readonly QueuedActivityReport[] {
    const rows = getDb()
        .prepare('SELECT * FROM activities ORDER BY rowid ASC')
        .all() as unknown as PendingActivityRow[];

    return intactRows('activities', rows).map(rowToEntry);
}

export function countQueue(userId: string): number {
    return getQueue().filter((entry) => entry.userId === userId).length;
}

setActivityQueuePendingProvider(() => getQueue().some((entry) => entry.uploadAttempts > 0));

export function hasPendingActivity(clientSessionId: string, upTo: string): boolean {
    return getQueue().some(
        (entry) => entry.clientSessionId === clientSessionId && entry.capturedAt <= upTo
    );
}

function removeQueueEntry(id: string): void {
    getDb().prepare('DELETE FROM activities WHERE id = ?').run(id);
}

export function discardQueue(): void {
    getDb().prepare('DELETE FROM activities').run();
}

export function discardSessionEntries(clientSessionId: string): void {
    getDb().prepare('DELETE FROM activities WHERE client_session_id = ?').run(clientSessionId);
}

function incrementUploadAttempts(id: string, uploadAttempts: number): void {
    getDb()
        .prepare('UPDATE activities SET upload_attempts = ? WHERE id = ?')
        .run(uploadAttempts, id);
}

function persistReport(
    meta: Pick<
        QueuedActivityReport,
        | 'clientSessionId'
        | 'organizationSlug'
        | 'taskId'
        | 'userId'
        | 'capturedAt'
        | 'mouseActivityPercent'
        | 'keyboardActivityPercent'
        | 'keystrokes'
        | 'mouseMovements'
        | 'meetingApp'
    >
): void {
    try {
        const id = randomUUID();
        const integrity = sealRow('activities', {
            id,
            client_session_id: meta.clientSessionId,
            organization_slug: meta.organizationSlug,
            task_id: meta.taskId,
            user_id: meta.userId,
            captured_at: meta.capturedAt,
            mouse_activity_percent: meta.mouseActivityPercent,
            keyboard_activity_percent: meta.keyboardActivityPercent,
            keystrokes: meta.keystrokes,
            mouse_movements: meta.mouseMovements,
            meeting_app: meta.meetingApp
        });

        getDb()
            .prepare(
                `INSERT INTO activities (
                    id, client_session_id, organization_slug, task_id, user_id,
                    captured_at, mouse_activity_percent, keyboard_activity_percent,
                    keystrokes, mouse_movements, meeting_app, upload_attempts, integrity
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
            )
            .run(
                id,
                meta.clientSessionId,
                meta.organizationSlug,
                meta.taskId,
                meta.userId,
                meta.capturedAt,
                meta.mouseActivityPercent,
                meta.keyboardActivityPercent,
                meta.keystrokes,
                meta.mouseMovements,
                meta.meetingApp,
                integrity
            );
    } catch (error) {
        console.error('[activity-report] failed to persist report', error);
    }
}

export async function retryQueuedUploads(): Promise<void> {
    const stored = readSession();
    const queue = getQueue();

    if (isActivityQueuePaused() || !stored || queue.length === 0) {
        return;
    }

    for (const entry of queue) {
        if (!isSessionSynced(entry.clientSessionId) || isBackedOff(entry.clientSessionId)) {
            continue;
        }

        const result = await uploadActivityReport(stored.token, entry);

        if (result.ok) {
            removeQueueEntry(entry.id);
            clearBackoff(entry.clientSessionId);
            continue;
        }

        if (result.errorKind === SYNC_FAILURE_KIND.ACCOUNT) {
            console.error('[activity-report] account-level error, pausing sync', entry.id);
            pauseAllSync();
            break;
        }

        if (result.errorKind === SYNC_FAILURE_KIND.REJECTED) {
            console.error('[activity-report] discarding rejected item', entry.id);
            removeQueueEntry(entry.id);
            continue;
        }

        if (result.errorKind === SYNC_FAILURE_KIND.THROTTLED) {
            noteThrottled(entry.clientSessionId);
            continue;
        }

        const uploadAttempts = entry.uploadAttempts + 1;

        console.error(
            '[activity-report] upload failed, will retry',
            entry.id,
            'attempt',
            uploadAttempts,
            'errorKind:',
            result.errorKind
        );

        incrementUploadAttempts(entry.id, uploadAttempts);
    }
}

function flushInterval(session: TrackingSession | null): void {
    const interval = takeIntervalActivity();

    if (!session || interval === null) {
        return;
    }

    persistReport({
        clientSessionId: session.clientSessionId,
        organizationSlug: session.organizationSlug,
        taskId: session.taskId,
        userId: session.userId,
        capturedAt: new TrustedDate().toISOString(),
        mouseActivityPercent: interval.mousePercent,
        keyboardActivityPercent: interval.keyboardPercent,
        keystrokes: interval.keystrokes,
        mouseMovements: interval.mouseMovements,
        meetingApp: interval.meetingApp
    });
}

function reportTick(): void {
    const session = getTracking();

    if (!session || session.status !== TRACKING_STATUS.RUNNING) {
        takeIntervalActivity();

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

export function reportBeforeCapture(session: TrackingSession): void {
    if (hasFullSample()) {
        flushInterval(session);
    }
}

let reportTimer: ReturnType<typeof setInterval> | null = null;

export function startActivityReportTimer(): void {
    stopActivityReportTimer();
    startActivitySampling();
    reportTimer = setInterval(reportTick, REPORT_INTERVAL_MS);
}

export function stopActivityReportTimer(): void {
    if (reportTimer !== null) {
        reportNow();
        clearInterval(reportTimer);
        reportTimer = null;
    }

    stopActivitySampling();
}
