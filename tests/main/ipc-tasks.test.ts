import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const listOrganizationTasks = vi.fn();
const getLastTrackedAtByTaskId = vi.fn();
const listClosedUnsyncedToday = vi.fn();
const isKnownOrganization = vi.fn();
const setTaskPinned = vi.fn();
const createPinnedTask = vi.fn();
const getSnapshot = vi.fn();
const seedDailyMs = vi.fn();
const hasDailyBase = vi.fn();
const emitTrackingStateChanged = vi.fn();

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('@/main/services/workspace', () => ({
    listOrganizations: vi.fn(),
    listOrganizationTasks: (...args: unknown[]) => listOrganizationTasks(...args),
    isKnownOrganization: (...args: unknown[]) => isKnownOrganization(...args)
}));

vi.mock('@/main/services/new-task', () => ({
    createPinnedTask: (...args: unknown[]) => createPinnedTask(...args),
    listCreatableProjects: vi.fn()
}));

vi.mock('@/main/services/task-pins', () => ({
    setTaskPinned: (...args: unknown[]) => setTaskPinned(...args)
}));

vi.mock('@/main/services/recent-tracked-tasks', () => ({
    getLastTrackedAtByTaskId: (...args: unknown[]) => getLastTrackedAtByTaskId(...args)
}));

vi.mock('@/main/services/tracking', () => ({
    listClosedUnsyncedToday: (...args: unknown[]) => listClosedUnsyncedToday(...args),
    getSnapshot: (...args: unknown[]) => getSnapshot(...args)
}));

vi.mock('@/main/services/tracking/daily-elapsed', () => ({
    seedDailyMs: (...args: unknown[]) => seedDailyMs(...args),
    hasDailyBase: (...args: unknown[]) => hasDailyBase(...args)
}));

vi.mock('@/main/ipc/tracking-events', () => ({
    emitTrackingStateChanged: (...args: unknown[]) => emitTrackingStateChanged(...args)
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
        isKnownOrganization.mockReset();
        setTaskPinned.mockReset();
        getSnapshot.mockReset();
        seedDailyMs.mockReset();
        hasDailyBase.mockReset();
        emitTrackingStateChanged.mockReset();
        getSnapshot.mockReturnValue(null);
        hasDailyBase.mockReturnValue(true);
        isKnownOrganization.mockReturnValue(true);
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

    it('seeds the main process daily totals from the list it just fetched, so a task switch resumes its logged time without another request', async () => {
        const tasks = [{ id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } }];

        listOrganizationTasks.mockResolvedValue({ ok: true, value: tasks });

        const handlers = await register(createWindow());

        await handlers['tasks:list']({}, { organizationSlug: 'atlas-labs' });

        expect(seedDailyMs).toHaveBeenCalledWith(tasks, null);
        expect(emitTrackingStateChanged).not.toHaveBeenCalled();
    });

    it('pushes the tracking state again when the seed gives the running task its daily total', async () => {
        const snapshot = { task: { id: 501 } };
        const win = createWindow();

        getSnapshot.mockReturnValue(snapshot);
        hasDailyBase.mockReturnValue(false);
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [{ id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } }]
        });

        const handlers = await register(win);

        await handlers['tasks:list']({}, { organizationSlug: 'atlas-labs' });

        expect(emitTrackingStateChanged).toHaveBeenCalledWith(win, snapshot);
    });

    it('does not seed anything when the list fails', async () => {
        listOrganizationTasks.mockResolvedValue({ ok: false, error: { code: 'rate_limited' } });

        const handlers = await register(createWindow());

        await handlers['tasks:list']({}, { organizationSlug: 'atlas-labs' });

        expect(seedDailyMs).not.toHaveBeenCalled();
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

    it('counts a period under half a second as one second', async () => {
        listClosedUnsyncedToday.mockReturnValue([{ taskId: 501, durationMs: 300 }]);

        const handlers = await register(createWindow());
        const result = await handlers['tasks:local-overlay'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual([{ taskId: 501, lastTrackedAt: null, unsyncedTodaySeconds: 1 }]);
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

describe('tasks set-pinned IPC (DTT-165)', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        isKnownOrganization.mockReset();
        setTaskPinned.mockReset();
        isKnownOrganization.mockReturnValue(true);
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
    });

    const valid = { organizationSlug: 'atlas-labs', taskId: 42, pinned: true };

    it('pins through the service with the stored token', async () => {
        setTaskPinned.mockResolvedValue({ ok: true, value: { taskId: 42, pinnedToday: true } });

        const handlers = await register(createWindow());
        const result = await handlers['tasks:set-pinned']({}, valid);

        expect(setTaskPinned).toHaveBeenCalledWith('token-123', 'atlas-labs', 42, true);
        expect(result).toEqual({ ok: true, taskId: 42, pinnedToday: true });
    });

    it('unpins through the service', async () => {
        setTaskPinned.mockResolvedValue({
            ok: true,
            value: { taskId: 42, pinnedToday: false }
        });

        const handlers = await register(createWindow());
        const result = await handlers['tasks:set-pinned']({}, { ...valid, pinned: false });

        expect(setTaskPinned).toHaveBeenCalledWith('token-123', 'atlas-labs', 42, false);
        expect(result).toEqual({ ok: true, taskId: 42, pinnedToday: false });
    });

    it.each([
        ['a missing payload', undefined],
        ['a bad slug', { ...valid, organizationSlug: '../x' }],
        ['a zero task id', { ...valid, taskId: 0 }],
        ['a negative task id', { ...valid, taskId: -3 }],
        ['a fractional task id', { ...valid, taskId: 4.2 }],
        ['a string task id', { ...valid, taskId: '42' }],
        ['an unsafe task id', { ...valid, taskId: Number.MAX_SAFE_INTEGER + 1 }],
        ['a non-boolean pin state', { ...valid, pinned: 'true' }],
        ['a missing pin state', { organizationSlug: 'atlas-labs', taskId: 42 }],
        ['an extra key', { ...valid, url: 'https://evil' }]
    ])('rejects %s without calling the service', async (_label, payload) => {
        const handlers = await register(createWindow());
        const result = await handlers['tasks:set-pinned']({}, payload);

        expect(result).toEqual({ ok: false, error: { code: 'unknown_error' } });
        expect(setTaskPinned).not.toHaveBeenCalled();
    });

    it('rejects an organization the member is not known to belong to', async () => {
        isKnownOrganization.mockReturnValue(false);

        const handlers = await register(createWindow());
        const result = await handlers['tasks:set-pinned']({}, valid);

        expect(isKnownOrganization).toHaveBeenCalledWith('atlas-labs');
        expect(result).toEqual({ ok: false, error: { code: 'forbidden' } });
        expect(setTaskPinned).not.toHaveBeenCalled();
    });

    it('returns session_expired without calling the service when no session is stored', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['tasks:set-pinned']({}, valid);

        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
        expect(setTaskPinned).not.toHaveBeenCalled();
    });

    it('clears the session when the backend rejects the token', async () => {
        setTaskPinned.mockResolvedValue({ ok: false, error: { code: 'session_expired' } });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers['tasks:set-pinned']({}, valid);

        expect(clearSession).toHaveBeenCalledTimes(1);
        expect(win.webContents.send).toHaveBeenCalledWith('auth:on-session-invalidated', {
            reason: 'session_expired'
        });
        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
    });

    it.each(['not_found', 'forbidden', 'network_error', 'unknown_error'])(
        'passes a %s failure through',
        async (code) => {
            setTaskPinned.mockResolvedValue({ ok: false, error: { code } });

            const handlers = await register(createWindow());
            const result = await handlers['tasks:set-pinned']({}, valid);

            expect(result).toEqual({ ok: false, error: { code } });
            expect(clearSession).not.toHaveBeenCalled();
        }
    );

    it('resolves to unknown_error instead of rejecting when the service throws', async () => {
        setTaskPinned.mockRejectedValue(new Error('boom'));

        const handlers = await register(createWindow());
        const result = await handlers['tasks:set-pinned']({}, valid);

        expect(result).toEqual({ ok: false, error: { code: 'unknown_error' } });
    });
});

describe('tasks create IPC (DTT-167)', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        isKnownOrganization.mockReset();
        createPinnedTask.mockReset();
        isKnownOrganization.mockReturnValue(true);
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
    });

    const valid = {
        organizationSlug: 'atlas-labs',
        title: '  Pair with Ana  ',
        projectId: 7,
        description: '  Repro first '
    };

    const created = {
        id: 128,
        title: 'Pair with Ana',
        project: { id: 7, name: 'Chronos' },
        trackedSecondsToday: 0,
        lastTrackedAt: null,
        requestedBy: null,
        pinnedToday: true
    };

    it('passes the trimmed draft to the service and returns the task', async () => {
        createPinnedTask.mockResolvedValue({ ok: true, value: created });

        const handlers = await register(createWindow());
        const result = await handlers['tasks:create']({}, valid);

        expect(createPinnedTask).toHaveBeenCalledWith('token-123', 'atlas-labs', {
            title: 'Pair with Ana',
            projectId: 7,
            description: 'Repro first'
        });
        expect(result).toEqual({ ok: true, task: created });
    });

    it.each([
        ['missing', undefined],
        ['empty', ''],
        ['blank', '   ']
    ])('leaves out a %s description', async (_label, description) => {
        createPinnedTask.mockResolvedValue({ ok: true, value: created });

        const handlers = await register(createWindow());
        await handlers['tasks:create']({}, { ...valid, description });

        expect(createPinnedTask.mock.calls[0][2]).toEqual({
            title: 'Pair with Ana',
            projectId: 7
        });
    });

    it.each([
        ['a missing payload', undefined],
        ['a bad slug', { ...valid, organizationSlug: 'Atlas' }],
        ['an empty title', { ...valid, title: '' }],
        ['a blank title', { ...valid, title: '    ' }],
        ['a title over 255 characters', { ...valid, title: 'x'.repeat(256) }],
        ['a non-string title', { ...valid, title: 42 }],
        ['a zero project id', { ...valid, projectId: 0 }],
        ['a negative project id', { ...valid, projectId: -1 }],
        ['a fractional project id', { ...valid, projectId: 1.5 }],
        ['a string project id', { ...valid, projectId: '7' }],
        ['an unsafe project id', { ...valid, projectId: Number.MAX_SAFE_INTEGER + 1 }],
        ['a description over 1000 characters', { ...valid, description: 'x'.repeat(1001) }],
        ['the removed assign flag', { ...valid, assignToMe: true }],
        ['an extra key', { ...valid, assigneeIds: [1] }]
    ])('rejects %s without calling the service', async (_label, payload) => {
        const handlers = await register(createWindow());
        const result = await handlers['tasks:create']({}, payload);

        expect(result).toEqual({ ok: false, error: { code: 'unknown_error' } });
        expect(createPinnedTask).not.toHaveBeenCalled();
    });

    it('accepts a title of exactly 255 characters once trimmed', async () => {
        createPinnedTask.mockResolvedValue({ ok: true, value: created });

        const handlers = await register(createWindow());
        await handlers['tasks:create']({}, { ...valid, title: ` ${'x'.repeat(255)} ` });

        expect(createPinnedTask.mock.calls[0][2].title).toHaveLength(255);
    });

    it('rejects an organization the member is not known to belong to', async () => {
        isKnownOrganization.mockReturnValue(false);

        const handlers = await register(createWindow());
        const result = await handlers['tasks:create']({}, valid);

        expect(result).toEqual({ ok: false, error: { code: 'forbidden' } });
        expect(createPinnedTask).not.toHaveBeenCalled();
    });

    it('returns session_expired without calling the service when no session is stored', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['tasks:create']({}, valid);

        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
        expect(createPinnedTask).not.toHaveBeenCalled();
    });

    it('passes field errors through', async () => {
        const error = {
            code: 'validation_failed',
            fields: { projectId: 'The selected project is not available.' }
        };
        createPinnedTask.mockResolvedValue({ ok: false, error });

        const handlers = await register(createWindow());
        const result = await handlers['tasks:create']({}, valid);

        expect(result).toEqual({ ok: false, error });
    });

    it('resolves to unknown_error instead of rejecting when the service throws', async () => {
        createPinnedTask.mockRejectedValue(new Error('boom'));

        const handlers = await register(createWindow());
        const result = await handlers['tasks:create']({}, valid);

        expect(result).toEqual({ ok: false, error: { code: 'unknown_error' } });
    });
});
