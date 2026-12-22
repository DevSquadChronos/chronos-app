import { randomUUID } from 'node:crypto';
import {
    SUSPICIOUS_DETAIL_MAX_LENGTH,
    SUSPICIOUS_MAX_DETAILS
} from '@/main/constants/suspicious-activity';
import { getDb } from '@/main/services/db';
import { intactRows, sealRow } from '@/main/services/integrity';
import { readSession } from '@/main/services/storage';
import { pauseAllSync } from '@/main/services/sync/account';
import { isSuspiciousActivityQueuePaused } from '@/main/services/sync/suspicious-activity-queue';
import { SUSPICIOUS_PATTERN, SUSPICIOUS_SEND_OUTCOME } from '@/main/types/suspicious-activity';
import type {
    NewSuspiciousOccurrence,
    QueuedSuspiciousOccurrence,
    SuspiciousCaptureContext,
    SuspiciousPattern,
    SuspiciousSendOutcome
} from '@/main/types/suspicious-activity';
import { postSuspiciousActivityEvent } from './api';

const TABLE = 'suspicious_activity_events';

interface SuspiciousActivityRow {
    id: string;
    user_id: string;
    organization_slug: string;
    pattern: SuspiciousPattern;
    occurred_at: string;
    details_json: string;
    upload_attempts: number;
    integrity: string | null;
}

function codePointLength(value: string): number {
    return Array.from(value).length;
}

function isWithinServerLimits(occurrence: NewSuspiciousOccurrence): boolean {
    const values = Object.values(occurrence.details);

    return (
        values.length <= SUSPICIOUS_MAX_DETAILS &&
        values.every((value) => codePointLength(value) <= SUSPICIOUS_DETAIL_MAX_LENGTH) &&
        (occurrence.pattern !== SUSPICIOUS_PATTERN.SUSPICIOUS_COMMAND ||
            (occurrence.details.command ?? '').length > 0)
    );
}

function rowToOccurrence(row: SuspiciousActivityRow): QueuedSuspiciousOccurrence {
    return {
        id: row.id,
        userId: row.user_id,
        organizationSlug: row.organization_slug,
        pattern: row.pattern,
        occurredAt: row.occurred_at,
        details: JSON.parse(row.details_json) as Record<string, string>,
        uploadAttempts: row.upload_attempts
    };
}

export function persistOccurrence(
    context: SuspiciousCaptureContext,
    occurrence: NewSuspiciousOccurrence
): string | null {
    if (!isWithinServerLimits(occurrence)) {
        console.error('[suspicious-activity] skipping occurrence outside server limits');

        return null;
    }

    const row = {
        id: randomUUID(),
        user_id: context.userId,
        organization_slug: context.organizationSlug,
        pattern: occurrence.pattern,
        occurred_at: occurrence.occurredAt,
        details_json: JSON.stringify(occurrence.details)
    };

    getDb()
        .prepare(
            `INSERT INTO ${TABLE} (
                id, user_id, organization_slug, pattern, occurred_at, details_json, integrity
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
            row.id,
            row.user_id,
            row.organization_slug,
            row.pattern,
            row.occurred_at,
            row.details_json,
            sealRow(TABLE, row)
        );

    return row.id;
}

function listPendingOccurrences(): QueuedSuspiciousOccurrence[] {
    const rows = getDb()
        .prepare(`SELECT * FROM ${TABLE} ORDER BY occurred_at ASC, rowid ASC`)
        .all() as unknown as SuspiciousActivityRow[];

    return intactRows(TABLE, rows).map(rowToOccurrence);
}

export function countPendingOccurrences(userId: string): number {
    const row = getDb()
        .prepare(`SELECT COUNT(*) AS count FROM ${TABLE} WHERE user_id = ?`)
        .get(userId) as { count: number };

    return row.count;
}

export function discardAll(): void {
    getDb().exec(`DELETE FROM ${TABLE}`);
}

function deleteOccurrence(id: string): void {
    getDb().prepare(`DELETE FROM ${TABLE} WHERE id = ?`).run(id);
}

function settle(occurrence: QueuedSuspiciousOccurrence, outcome: SuspiciousSendOutcome): boolean {
    switch (outcome) {
        case SUSPICIOUS_SEND_OUTCOME.ACCEPTED:
            deleteOccurrence(occurrence.id);

            return true;
        case SUSPICIOUS_SEND_OUTCOME.UNAUTHORIZED:
            console.error('[suspicious-activity] account-level error, pausing sync', occurrence.id);
            pauseAllSync();

            return false;
        case SUSPICIOUS_SEND_OUTCOME.FORBIDDEN:
        case SUSPICIOUS_SEND_OUTCOME.NOT_FOUND:
        case SUSPICIOUS_SEND_OUTCOME.INVALID:
            console.error('[suspicious-activity] dropping rejected event', occurrence.id, outcome);
            deleteOccurrence(occurrence.id);

            return true;
        case SUSPICIOUS_SEND_OUTCOME.RETRYABLE:
            console.error('[suspicious-activity] event upload failed, will retry', occurrence.id);
            getDb()
                .prepare(`UPDATE ${TABLE} SET upload_attempts = ? WHERE id = ?`)
                .run(occurrence.uploadAttempts + 1, occurrence.id);

            return false;
    }
}

async function runPass(): Promise<void> {
    const session = readSession();

    if (isSuspiciousActivityQueuePaused() || !session) {
        return;
    }

    for (const occurrence of listPendingOccurrences()) {
        if (occurrence.userId !== session.userId) {
            continue;
        }

        const outcome = await postSuspiciousActivityEvent(session.token, occurrence);

        if (!settle(occurrence, outcome)) {
            return;
        }
    }
}

let pass: Promise<void> | null = null;

export function flushSuspiciousActivityQueue(): Promise<void> {
    if (!pass) {
        pass = runPass().finally(() => {
            pass = null;
        });
    }

    return pass;
}
