import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';

const readSession = vi.fn();
const clearSession = vi.fn();
const readTimeEntries = vi.fn();
const openExternal = vi.fn();
const openProjectPage = vi.fn();
const listClosedUnsyncedToday = vi.fn();
const getTracking = vi.fn();
const stopLiveConnection = vi.fn();

vi.mock('electron', () => ({
    shell: { openExternal: (...args: unknown[]) => openExternal(...args) }
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('@/main/services/time-entries', () => ({
    readTimeEntries: (...args: unknown[]) => readTimeEntries(...args),
    openProjectPage: (...args: unknown[]) => openProjectPage(...args)
}));

vi.mock('@/main/services/tracking', () => ({
    listClosedUnsyncedToday: (...args: unknown[]) => listClosedUnsyncedToday(...args),
    getTracking: (...args: unknown[]) => getTracking(...args)
}));

vi.mock('@/main/services/live-updates', () => ({
    stopLiveConnection: (...args: unknown[]) => stopLiveConnection(...args)
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

const ENTRIES = [
    {
        id: 4821,
        startedAt: '2026-09-22T10:54:00.000Z',
        endedAt: '2026-09-22T10:58:00.000Z',
        trackedSeconds: 180,
        project: { id: 12, name: '[sparta] Claude Design' },
        task: { id: 907, title: 'New hours section' }
    }
];

function createWindow() {
    return {
        isDestroyed: () => false,
        webContents: { send: vi.fn() }
    };
}

async function register(win: ReturnType<typeof createWindow>) {
    const { registerTimeEntriesHandlers } = await import('@/main/ipc/time-entries');
    const handlers: Record<string, Handler> = {};

    registerTimeEntriesHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

describe('time entries IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        stopLiveConnection.mockReset();
        readTimeEntries.mockReset();
        openProjectPage.mockReset();
        openExternal.mockReset();
        listClosedUnsyncedToday.mockReset();
        getTracking.mockReset();
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        listClosedUnsyncedToday.mockReturnValue([]);
        getTracking.mockReturnValue(null);
    });

    it('registers the time-entries:list channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['time-entries:list']).toBeTypeOf('function');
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
        const result = await handlers['time-entries:list']({}, payload);

        expect(result).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR }
        });
        expect(readTimeEntries).not.toHaveBeenCalled();
    });

    it('does not echo the rejected slug back to the renderer', async () => {
        const handlers = await register(createWindow());
        const result = await handlers['time-entries:list'](
            {},
            { organizationSlug: '../../api/auth/me' }
        );

        expect(JSON.stringify(result)).not.toContain('auth/me');
    });

    it('returns the entries for a valid slug', async () => {
        readTimeEntries.mockResolvedValue({ ok: true, value: ENTRIES });

        const handlers = await register(createWindow());
        const result = await handlers['time-entries:list']({}, { organizationSlug: 'atlas-labs' });

        expect(readTimeEntries).toHaveBeenCalledWith('token-123', 'atlas-labs');
        expect(result).toEqual({ ok: true, entries: ENTRIES });
    });

    it('refuses without a stored session and never reaches the backend', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['time-entries:list']({}, { organizationSlug: 'atlas-labs' });

        expect(result).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });
        expect(readTimeEntries).not.toHaveBeenCalled();
    });

    it('clears the session and warns the window when the token has expired', async () => {
        readTimeEntries.mockResolvedValue({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers['time-entries:list']({}, { organizationSlug: 'atlas-labs' });

        expect(result).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });
        expect(clearSession).toHaveBeenCalledTimes(1);
        expect(win.webContents.send).toHaveBeenCalledWith(
            'auth:on-session-invalidated',
            expect.anything()
        );
    });

    it('closes the live connection when the token has expired', async () => {
        readTimeEntries.mockResolvedValue({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });

        const handlers = await register(createWindow());
        await handlers['time-entries:list']({}, { organizationSlug: 'atlas-labs' });

        expect(stopLiveConnection).toHaveBeenCalledTimes(1);
    });

    it.each([TASKS_ERROR_CODE.FORBIDDEN, TASKS_ERROR_CODE.UNKNOWN_ERROR])(
        'passes the %s failure through without clearing the session',
        async (code) => {
            readTimeEntries.mockResolvedValue({ ok: false, error: { code } });

            const handlers = await register(createWindow());
            const result = await handlers['time-entries:list'](
                {},
                { organizationSlug: 'atlas-labs' }
            );

            expect(result).toEqual({ ok: false, error: { code } });
            expect(clearSession).not.toHaveBeenCalled();
        }
    );

    it('shows local unsynced history instead of an error when offline (DTT-179)', async () => {
        readTimeEntries.mockResolvedValue({
            ok: false,
            error: { code: TASKS_ERROR_CODE.NETWORK_ERROR }
        });
        listClosedUnsyncedToday.mockReturnValue([
            {
                taskId: 501,
                taskTitle: 'Offline sync',
                projectName: 'Mobile App',
                periods: [
                    { startedAt: '2026-09-28T09:00:00.000Z', endedAt: '2026-09-28T09:05:00.000Z' }
                ]
            }
        ]);

        const handlers = await register(createWindow());
        const result = (await handlers['time-entries:list'](
            {},
            { organizationSlug: 'atlas-labs' }
        )) as { ok: true; entries: unknown[] };

        expect(result.ok).toBe(true);
        expect(result.entries).toEqual([
            {
                id: -1,
                startedAt: '2026-09-28T09:00:00.000Z',
                endedAt: '2026-09-28T09:05:00.000Z',
                trackedSeconds: 300,
                project: { id: null, name: 'Mobile App' },
                task: { id: 501, title: 'Offline sync' }
            }
        ]);
        expect(clearSession).not.toHaveBeenCalled();
    });

    it('merges local unsynced entries alongside the backend ones, sorted by start time', async () => {
        readTimeEntries.mockResolvedValue({ ok: true, value: ENTRIES });
        listClosedUnsyncedToday.mockReturnValue([
            {
                taskId: 501,
                taskTitle: 'Offline sync',
                projectName: 'Mobile App',
                periods: [
                    { startedAt: '2026-09-22T11:10:00.000Z', endedAt: '2026-09-22T11:15:00.000Z' }
                ]
            }
        ]);

        const handlers = await register(createWindow());
        const result = (await handlers['time-entries:list'](
            {},
            { organizationSlug: 'atlas-labs' }
        )) as { ok: true; entries: { startedAt: string }[] };

        expect(result.entries.map((entry) => entry.startedAt)).toEqual([
            ENTRIES[0].startedAt,
            '2026-09-22T11:10:00.000Z'
        ]);
    });

    it('never surfaces a still-open period as a local entry', async () => {
        readTimeEntries.mockResolvedValue({ ok: true, value: [] });
        listClosedUnsyncedToday.mockReturnValue([
            {
                taskId: 501,
                taskTitle: 'Offline sync',
                projectName: 'Mobile App',
                periods: [{ startedAt: '2026-09-22T11:10:00.000Z', endedAt: null }]
            }
        ]);

        const handlers = await register(createWindow());
        const result = (await handlers['time-entries:list'](
            {},
            { organizationSlug: 'atlas-labs' }
        )) as { ok: true; entries: unknown[] };

        expect(result.entries).toEqual([]);
    });

    it('shows the live session as in-progress once it exists, even before it syncs (DTT-179)', async () => {
        readTimeEntries.mockResolvedValue({
            ok: false,
            error: { code: TASKS_ERROR_CODE.NETWORK_ERROR }
        });
        getTracking.mockReturnValue({
            organizationSlug: 'atlas-labs',
            taskId: 501,
            taskTitle: 'Offline sync',
            projectName: 'Mobile App',
            syncState: 'pending',
            periods: [{ startedAt: '2026-09-28T09:00:00.000Z', endedAt: null }]
        });

        const handlers = await register(createWindow());
        const result = (await handlers['time-entries:list'](
            {},
            { organizationSlug: 'atlas-labs' }
        )) as { ok: true; entries: unknown[] };

        expect(result.entries).toEqual([
            {
                id: -1,
                startedAt: '2026-09-28T09:00:00.000Z',
                endedAt: null,
                trackedSeconds: 0,
                project: { id: null, name: 'Mobile App' },
                task: { id: 501, title: 'Offline sync' }
            }
        ]);
    });

    it('trusts the backend once the live session has synced, instead of duplicating it', async () => {
        readTimeEntries.mockResolvedValue({ ok: true, value: ENTRIES });
        getTracking.mockReturnValue({
            organizationSlug: 'atlas-labs',
            taskId: 501,
            taskTitle: 'Offline sync',
            projectName: 'Mobile App',
            syncState: 'synced',
            periods: [{ startedAt: '2026-09-28T09:00:00.000Z', endedAt: null }]
        });

        const handlers = await register(createWindow());
        const result = (await handlers['time-entries:list'](
            {},
            { organizationSlug: 'atlas-labs' }
        )) as { ok: true; entries: unknown[] };

        expect(result.entries).toEqual(ENTRIES);
    });

    it('ignores the live session when it belongs to a different organization', async () => {
        readTimeEntries.mockResolvedValue({ ok: true, value: [] });
        getTracking.mockReturnValue({
            organizationSlug: 'other-org',
            taskId: 501,
            taskTitle: 'Offline sync',
            projectName: 'Mobile App',
            syncState: 'pending',
            periods: [{ startedAt: '2026-09-28T09:00:00.000Z', endedAt: null }]
        });

        const handlers = await register(createWindow());
        const result = (await handlers['time-entries:list'](
            {},
            { organizationSlug: 'atlas-labs' }
        )) as { ok: true; entries: unknown[] };

        expect(result.entries).toEqual([]);
    });
});

describe('time entries open-project IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        openProjectPage.mockReset();
        readSession.mockReturnValue({ token: 'token-123' });
    });

    it('registers the time-entries:open-project channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['time-entries:open-project']).toBeTypeOf('function');
    });

    it('opens the project page for a valid payload', async () => {
        const handlers = await register(createWindow());

        await handlers['time-entries:open-project'](
            {},
            { organizationSlug: 'atlas-labs', projectId: 12 }
        );

        expect(openProjectPage).toHaveBeenCalledWith('atlas-labs', 12);
    });

    it.each([
        ['a missing payload', undefined],
        ['a null payload', null],
        ['a non-object payload', 'atlas-labs'],
        ['a slug with a path traversal segment', { organizationSlug: '../../etc', projectId: 12 }],
        ['a slug with a slash', { organizationSlug: 'atlas/labs', projectId: 12 }],
        ['a slug with uppercase characters', { organizationSlug: 'Atlas-Labs', projectId: 12 }],
        ['an over-long slug', { organizationSlug: 'a'.repeat(65), projectId: 12 }],
        ['a missing project id', { organizationSlug: 'atlas-labs' }],
        ['a non-numeric project id', { organizationSlug: 'atlas-labs', projectId: '12' }],
        ['a fractional project id', { organizationSlug: 'atlas-labs', projectId: 1.5 }],
        ['a zero project id', { organizationSlug: 'atlas-labs', projectId: 0 }],
        ['a negative project id', { organizationSlug: 'atlas-labs', projectId: -3 }],
        [
            'a project id carrying a url',
            { organizationSlug: 'atlas-labs', projectId: 'file:///etc/passwd' }
        ]
    ])('refuses %s without opening anything', async (_label, payload) => {
        const handlers = await register(createWindow());

        await handlers['time-entries:open-project']({}, payload);

        expect(openProjectPage).not.toHaveBeenCalled();
    });
});
