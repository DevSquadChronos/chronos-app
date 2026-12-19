import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DB_DIR = '/tmp/dtt-app-test-control-queue';
const DB_PATH = join(DB_DIR, 'chronos.sqlite3');

const readSession = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(DB_DIR) }
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args)
}));

function removeDbFiles() {
    for (const suffix of ['', '-wal', '-shm']) {
        rmSync(`${DB_PATH}${suffix}`, { force: true });
    }
}

async function loadQueue() {
    vi.resetModules();
    const [queue, db] = await Promise.all([
        import('@/main/services/sync/control-queue'),
        import('@/main/services/db')
    ]);

    return { ...queue, db: db.getDb() };
}

function insertRow(
    db: DatabaseSync,
    overrides: {
        clientSessionId?: string;
        syncState?: string;
        isCurrent?: number;
        updatedAt?: string;
        organizationSlug?: string;
        userId?: string;
    } = {}
) {
    db.prepare(
        `INSERT INTO tracking_sessions (
            client_session_id, organization_slug, user_id, task_id, task_title,
            project_name, status, started_at, duration_ms, periods_json,
            sync_state, is_current, updated_at
        ) VALUES (?, ?, ?, 501, 'Offline sync', 'Mobile App', 'running',
            '2026-09-04T13:00:00.000Z', 0, '[]', ?, ?, ?)`
    ).run(
        overrides.clientSessionId ?? 'session-1',
        overrides.organizationSlug ?? 'atlas-labs',
        overrides.userId ?? 'member-1',
        overrides.syncState ?? 'pending',
        overrides.isCurrent ?? 1,
        overrides.updatedAt ?? '2026-09-04T13:00:00.000Z'
    );
}

describe('control queue', () => {
    beforeEach(() => {
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        mkdirSync(DB_DIR, { recursive: true });
        removeDbFiles();
    });

    afterEach(() => {
        removeDbFiles();
    });

    it('reports idle with nothing pending', async () => {
        const queue = await loadQueue();

        expect(queue.getControlQueueState()).toBe('idle');
    });

    it('reports pending once a row is pending', async () => {
        const queue = await loadQueue();
        insertRow(queue.db, { syncState: 'pending' });

        expect(queue.getControlQueueState()).toBe('pending');
    });

    it('reports pending for a failed row too, not just pending ones', async () => {
        const queue = await loadQueue();
        insertRow(queue.db, { syncState: 'failed' });

        expect(queue.getControlQueueState()).toBe('pending');
    });

    it('does not surface a synced or rejected row as pending', async () => {
        const queue = await loadQueue();
        insertRow(queue.db, { clientSessionId: 's-synced', syncState: 'synced' });
        insertRow(queue.db, { clientSessionId: 's-rejected', syncState: 'rejected', isCurrent: 0 });

        expect(queue.getControlQueueState()).toBe('idle');
    });

    it('survives a fresh module load — durable, not in-memory', async () => {
        const first = await loadQueue();
        insertRow(first.db, { syncState: 'failed' });

        const second = await loadQueue();

        expect(second.getControlQueueState()).toBe('pending');
    });

    it('retryPending calls the registered handler for every pending row', async () => {
        const queue = await loadQueue();
        const handler = vi.fn().mockResolvedValue(undefined);

        insertRow(queue.db, { clientSessionId: 'session-a', organizationSlug: 'atlas-labs' });
        insertRow(queue.db, {
            clientSessionId: 'session-b',
            organizationSlug: 'counting-works',
            isCurrent: 0
        });

        queue.setRetryHandler(handler);
        await queue.retryPending();

        expect(handler).toHaveBeenCalledTimes(2);
        const ids = handler.mock.calls.map(([session]) => session.clientSessionId).sort();
        expect(ids).toEqual(['session-a', 'session-b']);
    });

    it("leaves another member's pending rows for that member (DTT-360)", async () => {
        const queue = await loadQueue();
        const handler = vi.fn().mockResolvedValue(undefined);

        insertRow(queue.db, { clientSessionId: 'session-a', userId: 'member-2' });
        queue.setRetryHandler(handler);
        await queue.retryPending();
        queue.discardPending();

        expect(handler).not.toHaveBeenCalled();
        expect(queue.countPending()).toBe(0);
        expect(queue.getControlQueueState()).toBe('idle');

        readSession.mockReturnValue({ token: 'token-456', userId: 'member-2' });
        await queue.retryPending();

        expect(handler).toHaveBeenCalledWith(
            expect.objectContaining({ clientSessionId: 'session-a', userId: 'member-2' })
        );
        expect(queue.countPending()).toBe(1);
    });

    it('reports nothing pending while nobody is signed in (DTT-360)', async () => {
        const queue = await loadQueue();
        const handler = vi.fn().mockResolvedValue(undefined);

        insertRow(queue.db, { syncState: 'pending' });
        readSession.mockReturnValue(null);
        queue.setRetryHandler(handler);
        await queue.retryPending();

        expect(handler).not.toHaveBeenCalled();
        expect(queue.countPending()).toBe(0);
    });

    it('retries oldest first', async () => {
        const queue = await loadQueue();
        const order: string[] = [];
        const handler = vi.fn().mockImplementation(async (session) => {
            order.push(session.clientSessionId);
        });

        insertRow(queue.db, {
            clientSessionId: 'newer',
            updatedAt: '2026-09-04T13:05:00.000Z',
            isCurrent: 0
        });
        insertRow(queue.db, {
            clientSessionId: 'older',
            updatedAt: '2026-09-04T13:00:00.000Z'
        });

        queue.setRetryHandler(handler);
        await queue.retryPending();

        expect(order).toEqual(['older', 'newer']);
    });

    it('retryPending skips a session that is backed off and still retries the others', async () => {
        const queue = await loadQueue();
        const { noteThrottled } = await import('@/main/services/sync/backoff');
        const handler = vi.fn().mockResolvedValue(undefined);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);

        insertRow(queue.db, { clientSessionId: 'session-a' });
        insertRow(queue.db, { clientSessionId: 'session-b', isCurrent: 0 });
        noteThrottled('session-a');

        queue.setRetryHandler(handler);
        await queue.retryPending();

        const ids = handler.mock.calls.map(([session]) => session.clientSessionId);
        expect(ids).toEqual(['session-b']);
    });

    it('does nothing when nothing is pending', async () => {
        const queue = await loadQueue();
        const handler = vi.fn();

        queue.setRetryHandler(handler);
        await queue.retryPending();

        expect(handler).not.toHaveBeenCalled();
    });

    it('does nothing without a registered handler', async () => {
        const queue = await loadQueue();
        insertRow(queue.db, { syncState: 'pending' });

        await expect(queue.retryPending()).resolves.toBeUndefined();
    });

    it('reports paused regardless of pending rows', async () => {
        const queue = await loadQueue();
        insertRow(queue.db, { syncState: 'pending' });

        queue.pauseAccountSync();

        expect(queue.getControlQueueState()).toBe('paused');
    });

    it('does not attempt a retry while paused', async () => {
        const queue = await loadQueue();
        const handler = vi.fn().mockResolvedValue(undefined);

        insertRow(queue.db, { syncState: 'pending' });
        queue.setRetryHandler(handler);
        queue.pauseAccountSync();
        await queue.retryPending();

        expect(handler).not.toHaveBeenCalled();
    });

    it('never discards the durable row just because sync is paused', async () => {
        const queue = await loadQueue();
        insertRow(queue.db, { syncState: 'pending' });

        queue.pauseAccountSync();

        const count = queue.db.prepare('SELECT COUNT(*) AS count FROM tracking_sessions').get() as {
            count: number;
        };
        expect(count.count).toBe(1);
    });

    it('exposes the paused flag through isControlQueuePaused', async () => {
        const queue = await loadQueue();

        expect(queue.isControlQueuePaused()).toBe(false);

        queue.pauseAccountSync();
        expect(queue.isControlQueuePaused()).toBe(true);

        queue.resumeAccountSync();
        expect(queue.isControlQueuePaused()).toBe(false);
    });

    it('tells the sync state listeners when sync is paused and resumed', async () => {
        const queue = await loadQueue();
        const { onSyncStateChanged } = await import('@/main/services/sync/events');
        const listener = vi.fn();
        const stop = onSyncStateChanged(listener);

        queue.pauseAccountSync();
        queue.resumeAccountSync();
        stop();
        queue.pauseAccountSync();

        expect(listener).toHaveBeenCalledTimes(2);
    });

    it('discards every pending row and keeps the synced ones', async () => {
        const queue = await loadQueue();

        insertRow(queue.db, { clientSessionId: 'pending-a', syncState: 'pending' });
        insertRow(queue.db, { clientSessionId: 'failed-b', syncState: 'failed', isCurrent: 0 });
        insertRow(queue.db, { clientSessionId: 'synced-c', syncState: 'synced', isCurrent: 0 });

        queue.discardPending();

        const remaining = queue.db
            .prepare('SELECT client_session_id AS id FROM tracking_sessions ORDER BY id')
            .all() as { id: string }[];
        expect(remaining).toEqual([{ id: 'synced-c' }]);
        expect(queue.getControlQueueState()).toBe('idle');
    });

    it('discards nothing when no row is pending', async () => {
        const queue = await loadQueue();

        insertRow(queue.db, { clientSessionId: 'synced-only', syncState: 'synced' });

        queue.discardPending();

        const count = queue.db.prepare('SELECT COUNT(*) AS count FROM tracking_sessions').get() as {
            count: number;
        };
        expect(count.count).toBe(1);
    });

    it('resumes retrying pending rows after resumeAccountSync', async () => {
        const queue = await loadQueue();
        const handler = vi.fn().mockResolvedValue(undefined);

        insertRow(queue.db, { syncState: 'pending' });
        queue.setRetryHandler(handler);
        queue.pauseAccountSync();
        queue.resumeAccountSync();
        await queue.retryPending();

        expect(handler).toHaveBeenCalledTimes(1);
    });
});
