import { randomUUID } from 'node:crypto';
import { getDb } from '@/main/services/db';
import { isGitRemoteMonitoringEnabled } from '@/main/services/monitoring-settings';
import { readSession } from '@/main/services/storage';
import { pauseAllSync } from '@/main/services/sync/account';
import { isGitRemoteQueuePaused } from '@/main/services/sync/git-remote-queue';
import { GIT_REMOTE_ACTION } from '@/main/types/git-remotes';
import type {
    GitCaptureContext,
    GitRemoteAction,
    NewGitRemoteEvent,
    QueuedGitRemoteEvent
} from '@/main/types/git-remotes';
import { GIT_REMOTE_SEND_OUTCOME, postGitRemoteEvent } from './api';
import type { GitRemoteSendOutcome } from './api';

const MAX_PATH_LENGTH = 4096;
const MAX_REMOTE_NAME_LENGTH = 255;
const MAX_URL_LENGTH = 2048;

interface GitRemoteEventRow {
    id: string;
    user_id: string;
    organization_slug: string;
    action: GitRemoteAction;
    repository_path: string;
    remote_name: string;
    url: string;
    previous_url: string | null;
    occurred_at: string;
    upload_attempts: number;
}

function rowToEvent(row: GitRemoteEventRow): QueuedGitRemoteEvent {
    return {
        id: row.id,
        userId: row.user_id,
        organizationSlug: row.organization_slug,
        action: row.action,
        repositoryPath: row.repository_path,
        remoteName: row.remote_name,
        url: row.url,
        previousUrl: row.previous_url,
        occurredAt: row.occurred_at,
        uploadAttempts: row.upload_attempts
    };
}

function isWithinServerLimits(event: NewGitRemoteEvent): boolean {
    const changed = event.action === GIT_REMOTE_ACTION.CHANGED;

    return (
        event.repositoryPath.startsWith('/') &&
        event.repositoryPath.length <= MAX_PATH_LENGTH &&
        event.remoteName.length > 0 &&
        event.remoteName.length <= MAX_REMOTE_NAME_LENGTH &&
        event.url.length > 0 &&
        event.url.length <= MAX_URL_LENGTH &&
        (changed
            ? event.previousUrl !== null &&
              event.previousUrl.length <= MAX_URL_LENGTH &&
              event.previousUrl !== event.url
            : event.previousUrl === null)
    );
}

export function persistEvents(
    context: GitCaptureContext,
    events: readonly NewGitRemoteEvent[]
): number {
    const valid = events.filter((event) => {
        if (isWithinServerLimits(event)) {
            return true;
        }

        console.error(
            '[git-remotes] skipping event outside server limits',
            event.repositoryPath,
            event.remoteName
        );

        return false;
    });

    if (valid.length === 0) {
        return 0;
    }

    const db = getDb();
    const statement = db.prepare(
        `INSERT INTO git_remote_events (
            id, user_id, organization_slug, action, repository_path, remote_name,
            url, previous_url, occurred_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    db.exec('BEGIN');

    try {
        for (const event of valid) {
            statement.run(
                randomUUID(),
                context.userId,
                context.organizationSlug,
                event.action,
                event.repositoryPath,
                event.remoteName,
                event.url,
                event.previousUrl,
                context.occurredAt
            );
        }

        db.exec('COMMIT');
    } catch (error) {
        db.exec('ROLLBACK');

        throw error;
    }

    return valid.length;
}

export function listPendingEvents(): QueuedGitRemoteEvent[] {
    const rows = getDb()
        .prepare('SELECT * FROM git_remote_events ORDER BY occurred_at ASC, rowid ASC')
        .all() as unknown as GitRemoteEventRow[];

    return rows.map(rowToEvent);
}

export function countPendingEvents(userId: string): number {
    const row = getDb()
        .prepare('SELECT COUNT(*) AS count FROM git_remote_events WHERE user_id = ?')
        .get(userId) as { count: number };

    return row.count;
}

export function discardFor(userId: string, organizationSlug: string): void {
    getDb()
        .prepare('DELETE FROM git_remote_events WHERE user_id = ? AND organization_slug = ?')
        .run(userId, organizationSlug);
}

export function discardAll(): void {
    getDb().exec('DELETE FROM git_remote_events');
}

function deleteEvent(id: string): void {
    getDb().prepare('DELETE FROM git_remote_events WHERE id = ?').run(id);
}

function incrementUploadAttempts(event: QueuedGitRemoteEvent): void {
    getDb()
        .prepare('UPDATE git_remote_events SET upload_attempts = ? WHERE id = ?')
        .run(event.uploadAttempts + 1, event.id);
}

function settleEvent(event: QueuedGitRemoteEvent, outcome: GitRemoteSendOutcome): boolean {
    switch (outcome) {
        case GIT_REMOTE_SEND_OUTCOME.ACCEPTED:
            deleteEvent(event.id);

            return true;
        case GIT_REMOTE_SEND_OUTCOME.UNAUTHORIZED:
            console.error('[git-remotes] account-level error, pausing sync', event.id);
            pauseAllSync();

            return false;
        case GIT_REMOTE_SEND_OUTCOME.FORBIDDEN:
        case GIT_REMOTE_SEND_OUTCOME.NOT_FOUND:
        case GIT_REMOTE_SEND_OUTCOME.INVALID:
            console.error('[git-remotes] dropping rejected event', event.id, outcome);
            deleteEvent(event.id);

            return true;
        case GIT_REMOTE_SEND_OUTCOME.RETRYABLE:
            console.error('[git-remotes] event upload failed, will retry', event.id);
            incrementUploadAttempts(event);

            return false;
    }
}

async function runPass(): Promise<void> {
    const session = readSession();

    if (isGitRemoteQueuePaused() || !session) {
        return;
    }

    for (const event of listPendingEvents()) {
        if (event.userId !== session.userId) {
            continue;
        }

        if (!isGitRemoteMonitoringEnabled(event.userId, event.organizationSlug)) {
            continue;
        }

        const outcome = await postGitRemoteEvent(session.token, event);

        if (!settleEvent(event, outcome)) {
            return;
        }
    }
}

let pass: Promise<void> | null = null;

export function flushGitRemoteQueue(): Promise<void> {
    if (!pass) {
        pass = runPass().finally(() => {
            pass = null;
        });
    }

    return pass;
}
