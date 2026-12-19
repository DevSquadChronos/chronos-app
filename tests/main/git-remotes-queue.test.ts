import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GIT_REMOTES_MIGRATION } from '@/main/database/migrations/git-remotes';
import type { NewGitRemoteEvent, StrippedUrl } from '@/main/types/git-remotes';

let db: DatabaseSync;
const readSession = vi.fn();
const postGitRemoteEvent = vi.fn();
const pauseAllSync = vi.fn();
const isGitRemoteMonitoringEnabled = vi.fn();
const isGitRemoteQueuePaused = vi.fn();

vi.mock('@/main/services/db', () => ({
    getDb: () => db
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args)
}));

vi.mock('@/main/services/sync/account', () => ({
    pauseAllSync: (...args: unknown[]) => pauseAllSync(...args)
}));

vi.mock('@/main/services/sync/git-remote-queue', () => ({
    isGitRemoteQueuePaused: (...args: unknown[]) => isGitRemoteQueuePaused(...args)
}));

vi.mock('@/main/services/monitoring-settings', () => ({
    isGitRemoteMonitoringEnabled: (...args: unknown[]) => isGitRemoteMonitoringEnabled(...args)
}));

vi.mock('@/main/services/git-remotes/api', () => ({
    GIT_REMOTE_SEND_OUTCOME: {
        ACCEPTED: 'accepted',
        UNAUTHORIZED: 'unauthorized',
        FORBIDDEN: 'forbidden',
        NOT_FOUND: 'not-found',
        INVALID: 'invalid',
        RETRYABLE: 'retryable'
    },
    postGitRemoteEvent: (...args: unknown[]) => postGitRemoteEvent(...args)
}));

function context(overrides: Record<string, string> = {}) {
    return {
        userId: 'member-1',
        organizationSlug: 'atlas-labs',
        occurredAt: '2026-10-15T12:00:00+00:00',
        ...overrides
    };
}

function added(remoteName = 'origin', overrides: Partial<NewGitRemoteEvent> = {}) {
    return {
        action: 'added' as const,
        repositoryPath: '/Users/ana/Projects/chronos',
        remoteName,
        url: 'https://github.com/org/chronos.git' as StrippedUrl,
        previousUrl: null,
        ...overrides
    };
}

function count(): number {
    return (
        db.prepare('SELECT COUNT(*) AS count FROM git_remote_events').get() as { count: number }
    ).count;
}

async function loadQueue() {
    vi.resetModules();

    return import('@/main/services/git-remotes/queue');
}

describe('git remote queue', () => {
    let errorSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        db = new DatabaseSync(':memory:');

        for (const statement of GIT_REMOTES_MIGRATION) {
            db.exec(statement);
        }

        vi.clearAllMocks();
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        postGitRemoteEvent.mockResolvedValue('accepted');
        isGitRemoteMonitoringEnabled.mockReturnValue(true);
        isGitRemoteQueuePaused.mockReturnValue(false);
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    describe('persistence', () => {
        it('stores events with the capture context and a generated id', async () => {
            const queue = await loadQueue();

            expect(queue.persistEvents(context(), [added()])).toBe(1);

            const [event] = queue.listPendingEvents();

            expect(event).toMatchObject({
                userId: 'member-1',
                organizationSlug: 'atlas-labs',
                action: 'added',
                repositoryPath: '/Users/ana/Projects/chronos',
                remoteName: 'origin',
                url: 'https://github.com/org/chronos.git',
                previousUrl: null,
                occurredAt: '2026-10-15T12:00:00+00:00',
                uploadAttempts: 0
            });
            expect(event.id).toMatch(/^[0-9a-f-]{36}$/);
        });

        it.each([
            ['a relative path', { repositoryPath: 'Projects/x' }],
            ['a path over 4096 characters', { repositoryPath: `/${'a'.repeat(4096)}` }],
            ['an empty remote name', { remoteName: '' }],
            ['a remote name over 255 characters', { remoteName: 'r'.repeat(256) }],
            ['a url over 2048 characters', { url: `https://${'a'.repeat(2048)}` as StrippedUrl }],
            ['a previous url on an added event', { previousUrl: 'x' as StrippedUrl }]
        ])('skips an event with %s without logging its url', async (_label, overrides) => {
            const queue = await loadQueue();

            expect(queue.persistEvents(context(), [added('origin', overrides)])).toBe(0);
            expect(count()).toBe(0);
            expect(JSON.stringify(errorSpy.mock.calls)).not.toContain('github.com');
        });

        it.each([
            ['without a previous url', null],
            ['whose previous url equals the url', 'https://github.com/org/chronos.git']
        ])('skips a changed event %s', async (_label, previousUrl) => {
            const queue = await loadQueue();

            queue.persistEvents(context(), [
                added('origin', {
                    action: 'changed',
                    previousUrl: previousUrl as StrippedUrl | null
                })
            ]);

            expect(count()).toBe(0);
        });

        it('rolls back every event of the batch when one insert fails', async () => {
            const queue = await loadQueue();

            db.exec(`CREATE TRIGGER fail_second BEFORE INSERT ON git_remote_events
                WHEN NEW.remote_name = 'upstream' BEGIN SELECT RAISE(ABORT, 'boom'); END`);

            expect(() => queue.persistEvents(context(), [added(), added('upstream')])).toThrow();
            expect(count()).toBe(0);
        });

        it('counts and discards per member and organization', async () => {
            const queue = await loadQueue();

            queue.persistEvents(context(), [added()]);
            queue.persistEvents(context({ organizationSlug: 'orbit-works' }), [added()]);
            queue.persistEvents(context({ userId: 'member-2' }), [added()]);

            expect(queue.countPendingEvents('member-1')).toBe(2);
            expect(queue.countPendingEvents('member-2')).toBe(1);

            queue.discardFor('member-1', 'atlas-labs');
            expect(queue.countPendingEvents('member-1')).toBe(1);

            queue.discardAll();
            expect(queue.countPendingEvents('member-1')).toBe(0);
            expect(queue.countPendingEvents('member-2')).toBe(0);
        });
    });

    describe('flush', () => {
        it('sends events in the order they happened and deletes accepted ones', async () => {
            const queue = await loadQueue();

            queue.persistEvents(context({ occurredAt: '2026-10-15T12:00:02+00:00' }), [
                added('second')
            ]);
            queue.persistEvents(context({ occurredAt: '2026-10-15T12:00:01+00:00' }), [
                added('first')
            ]);

            await queue.flushGitRemoteQueue();

            expect(postGitRemoteEvent.mock.calls.map(([, event]) => event.remoteName)).toEqual([
                'first',
                'second'
            ]);
            expect(count()).toBe(0);
        });

        it('stops the pass on a retryable failure and counts the attempt', async () => {
            const queue = await loadQueue();

            queue.persistEvents(context(), [added('origin'), added('upstream')]);
            postGitRemoteEvent.mockResolvedValue('retryable');

            await queue.flushGitRemoteQueue();

            expect(postGitRemoteEvent).toHaveBeenCalledTimes(1);
            expect(queue.listPendingEvents()[0].uploadAttempts).toBe(1);
            expect(count()).toBe(2);
        });

        it('pauses all sync on 401 and keeps the event', async () => {
            const queue = await loadQueue();

            queue.persistEvents(context(), [added()]);
            postGitRemoteEvent.mockResolvedValue('unauthorized');

            await queue.flushGitRemoteQueue();

            expect(pauseAllSync).toHaveBeenCalledTimes(1);
            expect(count()).toBe(1);
        });

        it.each(['forbidden', 'not-found', 'invalid'])(
            'drops a %s event, keeps going, and never pauses other sync',
            async (outcome) => {
                const queue = await loadQueue();

                queue.persistEvents(context(), [added('origin'), added('upstream')]);
                postGitRemoteEvent.mockResolvedValueOnce(outcome).mockResolvedValue('accepted');

                await queue.flushGitRemoteQueue();

                expect(postGitRemoteEvent).toHaveBeenCalledTimes(2);
                expect(pauseAllSync).not.toHaveBeenCalled();
                expect(count()).toBe(0);
                expect(JSON.stringify(errorSpy.mock.calls)).not.toContain('github.com');
            }
        );

        it('never sends another member’s events', async () => {
            const queue = await loadQueue();

            queue.persistEvents(context({ userId: 'member-2' }), [added()]);

            await queue.flushGitRemoteQueue();

            expect(postGitRemoteEvent).not.toHaveBeenCalled();
            expect(count()).toBe(1);
        });

        it('skips events of an organization whose setting is off', async () => {
            const queue = await loadQueue();

            queue.persistEvents(context(), [added()]);
            isGitRemoteMonitoringEnabled.mockReturnValue(false);

            await queue.flushGitRemoteQueue();

            expect(postGitRemoteEvent).not.toHaveBeenCalled();
        });

        it('does nothing while paused or without a session', async () => {
            const queue = await loadQueue();

            queue.persistEvents(context(), [added()]);
            isGitRemoteQueuePaused.mockReturnValue(true);
            await queue.flushGitRemoteQueue();

            isGitRemoteQueuePaused.mockReturnValue(false);
            readSession.mockReturnValue(null);
            await queue.flushGitRemoteQueue();

            expect(postGitRemoteEvent).not.toHaveBeenCalled();
        });

        it('runs a single pass at a time', async () => {
            const queue = await loadQueue();

            queue.persistEvents(context(), [added()]);

            await Promise.all([queue.flushGitRemoteQueue(), queue.flushGitRemoteQueue()]);

            expect(postGitRemoteEvent).toHaveBeenCalledTimes(1);
        });
    });
});
