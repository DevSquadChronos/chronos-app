import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const listOrganizationTasks = vi.fn();
const getLastTrackedAtByTaskId = vi.fn();
const listClosedUnsyncedToday = vi.fn();
const readRecentDayTotals = vi.fn();

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('@/main/services/workspace', () => ({
    listOrganizations: vi.fn(),
    listOrganizationTasks: (...args: unknown[]) => listOrganizationTasks(...args)
}));

vi.mock('@/main/services/recent-tracked-tasks', () => ({
    getLastTrackedAtByTaskId: (...args: unknown[]) => getLastTrackedAtByTaskId(...args)
}));

vi.mock('@/main/services/recent-day-totals', () => ({
    readRecentDayTotals: (...args: unknown[]) => readRecentDayTotals(...args)
}));

vi.mock('@/main/services/tracking', () => ({
    listClosedUnsyncedToday: (...args: unknown[]) => listClosedUnsyncedToday(...args)
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

function createWindow() {
    return {
        isDestroyed: () => false,
        webContents: { send: vi.fn() }
    };
}

async function register(win: ReturnType<typeof createWindow>) {
    const { registerTaskHandlers } = await import('@/main/ipc/tasks');
    const handlers: Record<string, Handler> = {};

    registerTaskHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

describe('tasks IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        listOrganizationTasks.mockReset();
        getLastTrackedAtByTaskId.mockReset();
        listClosedUnsyncedToday.mockReset();
        readRecentDayTotals.mockReset();
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        getLastTrackedAtByTaskId.mockReturnValue(new Map());
        listClosedUnsyncedToday.mockReturnValue([]);
    });

    it('registers the tasks:list channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['tasks:list']).toBeTypeOf('function');
    });

    it.each([
        ['a missing payload', undefined],
        ['a null payload', null],
        ['a non-object payload', 'atlas-labs'],
        ['an array payload', ['atlas-labs']],
        ['a non-string slug', { organizationSlug: 42 }],
        ['an empty slug', { organizationSlug: '' }],
        ['a slug with a path traversal segment', { organizationSlug: '../../api/auth/me' }],
        ['a slug with a slash', { organizationSlug: 'atlas/labs' }],
        ['a slug with uppercase characters', { organizationSlug: 'Atlas-Labs' }],
        ['a slug starting with a hyphen', { organizationSlug: '-atlas' }],
        ['an over-long slug', { organizationSlug: 'a'.repeat(65) }]
    ])('rejects %s without calling the backend', async (_label, payload) => {
        const handlers = await register(createWindow());
        const result = await handlers['tasks:list']({}, payload);

        expect(result).toEqual({ ok: false, error: { code: 'unknown_error' } });
        expect(listOrganizationTasks).not.toHaveBeenCalled();
    });

    it('returns session_expired without calling the backend when no session is stored', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['tasks:list']({}, { organizationSlug: 'atlas-labs' });

        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
        expect(listOrganizationTasks).not.toHaveBeenCalled();
    });

    it('passes a valid slug and the stored token to the service', async () => {
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [{ id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } }]
        });

        const handlers = await register(createWindow());
        const result = await handlers['tasks:list']({}, { organizationSlug: 'atlas-labs' });

        expect(listOrganizationTasks).toHaveBeenCalledWith('token-123', 'atlas-labs');
        expect(result).toEqual({
            ok: true,
            tasks: [
                {
                    id: 501,
                    title: 'Offline sync',
                    project: { id: 7, name: 'Mobile App' },
                    lastTrackedAt: null
                }
            ]
        });
    });

    it('treats an empty task list as success', async () => {
        listOrganizationTasks.mockResolvedValue({ ok: true, value: [] });

        const handlers = await register(createWindow());
        const result = await handlers['tasks:list']({}, { organizationSlug: 'atlas-labs' });

        expect(result).toEqual({ ok: true, tasks: [] });
    });

    it('merges the locally recorded last-tracked time into each task', async () => {
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                { id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } },
                { id: 502, title: 'Retry queue', project: { id: 7, name: 'Mobile App' } }
            ]
        });
        getLastTrackedAtByTaskId.mockReturnValue(new Map([[502, '2026-09-22T10:00:00.000Z']]));

        const handlers = await register(createWindow());
        const result = (await handlers['tasks:list']({}, { organizationSlug: 'atlas-labs' })) as {
            ok: true;
            tasks: Array<{ id: number; lastTrackedAt: string | null }>;
        };

        expect(result.tasks.find((task) => task.id === 501)?.lastTrackedAt).toBeNull();
        expect(result.tasks.find((task) => task.id === 502)?.lastTrackedAt).toBe(
            '2026-09-22T10:00:00.000Z'
        );
    });

    it('fails soft to a null last-tracked time when the local store errors', async () => {
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [{ id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } }]
        });
        getLastTrackedAtByTaskId.mockImplementation(() => {
            throw new Error('disk error');
        });

        const handlers = await register(createWindow());
        const result = (await handlers['tasks:list']({}, { organizationSlug: 'atlas-labs' })) as {
            ok: true;
            tasks: Array<{ lastTrackedAt: string | null }>;
        };

        expect(result.ok).toBe(true);
        expect(result.tasks[0].lastTrackedAt).toBeNull();
    });

    it('clears the session and notifies the window when the backend rejects the token', async () => {
        listOrganizationTasks.mockResolvedValue({ ok: false, error: { code: 'session_expired' } });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers['tasks:list']({}, { organizationSlug: 'atlas-labs' });

        expect(clearSession).toHaveBeenCalledTimes(1);
        expect(win.webContents.send).toHaveBeenCalledWith('auth:on-session-invalidated', {
            reason: 'session_expired'
        });
        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
    });

    it('passes a forbidden organization through without clearing the session', async () => {
        listOrganizationTasks.mockResolvedValue({ ok: false, error: { code: 'forbidden' } });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers['tasks:list']({}, { organizationSlug: 'other-org' });

        expect(clearSession).not.toHaveBeenCalled();
        expect(win.webContents.send).not.toHaveBeenCalled();
        expect(result).toEqual({ ok: false, error: { code: 'forbidden' } });
    });
});

describe('tasks local overlay IPC (DTT-179)', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        listOrganizationTasks.mockReset();
        getLastTrackedAtByTaskId.mockReset();
        listClosedUnsyncedToday.mockReset();
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        getLastTrackedAtByTaskId.mockReturnValue(new Map());
        listClosedUnsyncedToday.mockReturnValue([]);
    });

    it('registers the tasks:local-overlay channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['tasks:local-overlay']).toBeTypeOf('function');
    });

    it('never touches the backend — purely local, no session required', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['tasks:local-overlay'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual([]);
        expect(listOrganizationTasks).not.toHaveBeenCalled();
    });

    it('rejects an invalid payload with an empty overlay instead of throwing', async () => {
        const handlers = await register(createWindow());

        await expect(
            handlers['tasks:local-overlay']({}, { organizationSlug: '../../etc' })
        ).resolves.toEqual([]);
    });

    it('reports the last-tracked timestamp for a task started offline', async () => {
        getLastTrackedAtByTaskId.mockReturnValue(new Map([[501, '2026-09-28T09:00:00.000Z']]));

        const handlers = await register(createWindow());
        const result = await handlers['tasks:local-overlay'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual([
            { taskId: 501, lastTrackedAt: '2026-09-28T09:00:00.000Z', unsyncedTodaySeconds: 0 }
        ]);
    });

    it('sums unsynced periods per task, scoped to the requested organization', async () => {
        listClosedUnsyncedToday.mockReturnValue([
            { taskId: 501, durationMs: 125_000 },
            { taskId: 501, durationMs: 30_000 }
        ]);

        const handlers = await register(createWindow());
        const result = await handlers['tasks:local-overlay'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(listClosedUnsyncedToday).toHaveBeenCalledWith('member-1', 'atlas-labs');
        expect(result).toEqual([{ taskId: 501, lastTrackedAt: null, unsyncedTodaySeconds: 155 }]);
    });

    it('merges both sources for the same task', async () => {
        getLastTrackedAtByTaskId.mockReturnValue(new Map([[501, '2026-09-28T09:00:00.000Z']]));
        listClosedUnsyncedToday.mockReturnValue([{ taskId: 501, durationMs: 125_000 }]);

        const handlers = await register(createWindow());
        const result = await handlers['tasks:local-overlay'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual([
            { taskId: 501, lastTrackedAt: '2026-09-28T09:00:00.000Z', unsyncedTodaySeconds: 125 }
        ]);
    });

    it('fails soft to an empty overlay when the local recency store errors', async () => {
        getLastTrackedAtByTaskId.mockImplementation(() => {
            throw new Error('disk error');
        });

        const handlers = await register(createWindow());
        const result = await handlers['tasks:local-overlay'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual([]);
    });

    it('fails soft, dropping only the unsynced-today piece, when the queue query errors', async () => {
        getLastTrackedAtByTaskId.mockReturnValue(new Map([[501, '2026-09-28T09:00:00.000Z']]));
        listClosedUnsyncedToday.mockImplementation(() => {
            throw new Error('disk error');
        });

        const handlers = await register(createWindow());
        const result = await handlers['tasks:local-overlay'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual([
            { taskId: 501, lastTrackedAt: '2026-09-28T09:00:00.000Z', unsyncedTodaySeconds: 0 }
        ]);
    });
});

describe('tasks recent day totals IPC (DTT-160)', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        readRecentDayTotals.mockReset();
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
    });

    it('registers the tasks:recent-day-totals channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['tasks:recent-day-totals']).toBeTypeOf('function');
    });

    it.each([
        ['a missing payload', undefined],
        ['a slug with a path traversal segment', { organizationSlug: '../../etc' }],
        ['a slug with uppercase characters', { organizationSlug: 'Atlas-Labs' }]
    ])('answers %s with no totals and no backend call', async (_label, payload) => {
        const handlers = await register(createWindow());

        expect(await handlers['tasks:recent-day-totals']({}, payload)).toEqual([]);
        expect(readRecentDayTotals).not.toHaveBeenCalled();
    });

    it('returns the past-day totals read with the stored session token', async () => {
        const totals = [{ taskId: 501, day: '2026-10-08', trackedSeconds: 6360 }];
        readRecentDayTotals.mockResolvedValue({ ok: true, value: totals });

        const handlers = await register(createWindow());
        const result = await handlers['tasks:recent-day-totals'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual(totals);
        expect(readRecentDayTotals).toHaveBeenCalledWith('token-123', 'atlas-labs');
    });

    it('answers with no totals when no session is stored', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['tasks:recent-day-totals'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual([]);
        expect(readRecentDayTotals).not.toHaveBeenCalled();
    });

    it('answers with no totals when the backend read fails', async () => {
        readRecentDayTotals.mockResolvedValue({ ok: false, error: { code: 'network_error' } });

        const handlers = await register(createWindow());
        const result = await handlers['tasks:recent-day-totals'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual([]);
    });
});
