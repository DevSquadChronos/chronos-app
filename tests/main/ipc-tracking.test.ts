import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const startTracking = vi.fn();
const pauseTracking = vi.fn();
const resumeTracking = vi.fn();
const abandonTracking = vi.fn();
const getTracking = vi.fn();
const setSyncState = vi.fn();
const setTimeEntryId = vi.fn();
const upsertTrackingSession = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue('/tmp/dtt-app-test') }
}));

vi.mock('../../src/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('../../src/main/services/tracking', async () => {
    const actual = await vi.importActual<typeof import('../../src/main/services/tracking')>(
        '../../src/main/services/tracking'
    );

    return {
        ...actual,
        startTracking: (...args: unknown[]) => startTracking(...args),
        pauseTracking: (...args: unknown[]) => pauseTracking(...args),
        resumeTracking: (...args: unknown[]) => resumeTracking(...args),
        abandonTracking: (...args: unknown[]) => abandonTracking(...args),
        getTracking: (...args: unknown[]) => getTracking(...args),
        setSyncState: (...args: unknown[]) => setSyncState(...args),
        setTimeEntryId: (...args: unknown[]) => setTimeEntryId(...args)
    };
});

vi.mock('../../src/main/services/tracking/api', () => ({
    upsertTrackingSession: (...args: unknown[]) => upsertTrackingSession(...args)
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

function createWindow() {
    return {
        isDestroyed: () => false,
        webContents: { send: vi.fn() }
    };
}

function trackingSession(overrides: Record<string, unknown> = {}) {
    return {
        clientSessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'atlas-labs',
        taskId: 501,
        taskTitle: 'Offline sync',
        projectName: 'Mobile App',
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        accumulatedMs: 0,
        runningSince: 1_757_000_000_000,
        runningSinceMono: 1000,
        periods: [{ startedAt: '2026-09-04T13:00:00.000Z', endedAt: null }],
        syncState: 'pending',
        timeEntryId: null,
        ...overrides
    };
}

async function register(win: ReturnType<typeof createWindow>) {
    const { registerTrackingHandlers } = await import('../../src/main/ipc/tracking');
    const handlers: Record<string, Handler> = {};

    registerTrackingHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

const VALID_START = {
    organizationSlug: 'atlas-labs',
    taskId: 501,
    taskTitle: 'Offline sync',
    projectName: 'Mobile App'
};

describe('tracking IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        startTracking.mockReset();
        pauseTracking.mockReset();
        resumeTracking.mockReset();
        abandonTracking.mockReset();
        getTracking.mockReset();
        setSyncState.mockReset();
        setTimeEntryId.mockReset();
        upsertTrackingSession.mockReset();

        readSession.mockReturnValue({ token: 'token-123', memberId: 'member-1' });
        getTracking.mockReturnValue(null);
        setSyncState.mockReturnValue(null);
        setTimeEntryId.mockReturnValue(null);
        upsertTrackingSession.mockResolvedValue({ ok: true, value: null });
    });

    it('registers every tracking channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['tracking:get-state']).toBeTypeOf('function');
        expect(handlers['tracking:start']).toBeTypeOf('function');
        expect(handlers['tracking:pause']).toBeTypeOf('function');
        expect(handlers['tracking:resume']).toBeTypeOf('function');
    });

    it('reports no open session at rest without touching the network', async () => {
        const handlers = await register(createWindow());
        const result = await handlers['tracking:get-state']({});

        expect(result).toEqual({ ok: true, tracking: null });
        expect(upsertTrackingSession).not.toHaveBeenCalled();
    });

    it.each([
        ['a missing payload', undefined],
        ['a null payload', null],
        ['a non-object payload', 'atlas-labs'],
        ['an array payload', [VALID_START]],
        ['a non-string slug', { ...VALID_START, organizationSlug: 42 }],
        ['an empty slug', { ...VALID_START, organizationSlug: '' }],
        [
            'a slug with a path traversal segment',
            { ...VALID_START, organizationSlug: '../../api/auth/me' }
        ],
        ['a slug with a slash', { ...VALID_START, organizationSlug: 'atlas/labs' }],
        ['a slug with uppercase characters', { ...VALID_START, organizationSlug: 'Atlas-Labs' }],
        ['a slug starting with a hyphen', { ...VALID_START, organizationSlug: '-atlas' }],
        ['an over-long slug', { ...VALID_START, organizationSlug: 'a'.repeat(65) }],
        ['a zero task id', { ...VALID_START, taskId: 0 }],
        ['a negative task id', { ...VALID_START, taskId: -1 }],
        ['a fractional task id', { ...VALID_START, taskId: 1.5 }],
        ['a non-number task id', { ...VALID_START, taskId: '501' }],
        [
            'a task id beyond the safe integer range',
            { ...VALID_START, taskId: Number.MAX_SAFE_INTEGER + 1 }
        ],
        ['an empty task title', { ...VALID_START, taskTitle: '' }],
        ['an over-long task title', { ...VALID_START, taskTitle: 'a'.repeat(256) }],
        ['a non-string task title', { ...VALID_START, taskTitle: null }],
        ['an empty project name', { ...VALID_START, projectName: '' }],
        ['an over-long project name', { ...VALID_START, projectName: 'a'.repeat(256) }]
    ])('rejects %s without opening a session', async (_label, payload) => {
        const handlers = await register(createWindow());
        const result = await handlers['tracking:start']({}, payload);

        expect(result).toEqual({ ok: false, error: { code: 'unknown_error' } });
        expect(startTracking).not.toHaveBeenCalled();
        expect(upsertTrackingSession).not.toHaveBeenCalled();
    });

    it('returns session_expired without opening a session when nobody is signed in', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['tracking:start']({}, VALID_START);

        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
        expect(startTracking).not.toHaveBeenCalled();
    });

    it('passes a valid payload through and answers with the snapshot', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });

        const handlers = await register(createWindow());
        const result = await handlers['tracking:start']({}, VALID_START);

        expect(startTracking).toHaveBeenCalledWith(VALID_START, 'member-1');
        expect(result).toEqual({
            ok: true,
            tracking: {
                sessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
                organizationSlug: 'atlas-labs',
                task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
                status: 'running',
                startedAt: '2026-09-04T13:00:00.000Z',
                accumulatedMs: 0,
                runningSince: 1_757_000_000_000,
                syncState: 'pending'
            }
        });
    });

    it('never leaks the monotonic origin or the raw periods over the bridge', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });

        const handlers = await register(createWindow());
        const result = (await handlers['tracking:start']({}, VALID_START)) as {
            tracking: Record<string, unknown>;
        };

        expect(result.tracking.runningSinceMono).toBeUndefined();
        expect(result.tracking.periods).toBeUndefined();
    });

    it.each([
        ['tracking:pause', 'not_tracking'],
        ['tracking:resume', 'not_tracking']
    ])('passes the %s rejection through untouched', async (channel, code) => {
        pauseTracking.mockReturnValue({ ok: false, error: { code } });
        resumeTracking.mockReturnValue({ ok: false, error: { code } });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers[channel]({});

        expect(result).toEqual({ ok: false, error: { code } });
        expect(upsertTrackingSession).not.toHaveBeenCalled();
        expect(win.webContents.send).not.toHaveBeenCalled();
    });

    it('exposes no channel able to end a session', async () => {
        const handlers = await register(createWindow());

        expect(handlers['tracking:stop']).toBeUndefined();
    });

    it('does not wait for the backend before answering a command', async () => {
        let settle: (value: unknown) => void = () => {};
        upsertTrackingSession.mockReturnValue(
            new Promise((resolve) => {
                settle = resolve;
            })
        );
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });

        const handlers = await register(createWindow());
        const result = (await handlers['tracking:start']({}, VALID_START)) as {
            ok: boolean;
            tracking: { syncState: string };
        };

        expect(result.ok).toBe(true);
        expect(result.tracking.syncState).toBe('pending');

        settle({ ok: true, value: 4110 });
    });

    it('binds the time entry the backend opened before announcing the synced session', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        setSyncState.mockReturnValue(trackingSession({ syncState: 'synced', timeEntryId: 4110 }));
        upsertTrackingSession.mockResolvedValue({ ok: true, value: 4110 });

        const win = createWindow();
        const handlers = await register(win);
        await handlers['tracking:start']({}, VALID_START);

        await vi.waitFor(() => expect(setTimeEntryId).toHaveBeenCalledTimes(1));

        expect(setTimeEntryId).toHaveBeenCalledWith('0d6d7f8e-1a2b-4c3d-9e0f-112233445566', 4110);
        expect(setTimeEntryId.mock.invocationCallOrder[0]).toBeLessThan(
            setSyncState.mock.invocationCallOrder[0]
        );
    });

    it('leaves the session without a time entry when the backend reports no open period', async () => {
        pauseTracking.mockReturnValue({
            ok: true,
            value: trackingSession({ status: 'paused', runningSince: null })
        });
        setSyncState.mockReturnValue(trackingSession({ status: 'paused', syncState: 'synced' }));
        upsertTrackingSession.mockResolvedValue({ ok: true, value: null });

        const win = createWindow();
        const handlers = await register(win);
        await handlers['tracking:pause']({});

        await vi.waitFor(() => expect(setTimeEntryId).toHaveBeenCalledTimes(1));

        expect(setTimeEntryId).toHaveBeenCalledWith(expect.any(String), null);
    });

    it('does not bind a time entry when the sync fails', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        setSyncState.mockReturnValue(trackingSession({ syncState: 'failed' }));
        upsertTrackingSession.mockResolvedValue({ ok: false, error: { code: 'unknown_error' } });

        const win = createWindow();
        const handlers = await register(win);
        await handlers['tracking:start']({}, VALID_START);

        await vi.waitFor(() => expect(setSyncState).toHaveBeenCalledTimes(1));

        expect(setTimeEntryId).not.toHaveBeenCalled();
    });

    it('clears the session and notifies the window when the backend rejects the token', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        getTracking.mockReturnValue(trackingSession());
        upsertTrackingSession.mockResolvedValue({
            ok: false,
            error: { code: 'session_expired' }
        });

        const win = createWindow();
        const handlers = await register(win);
        await handlers['tracking:start']({}, VALID_START);
        await vi.waitFor(() => expect(clearSession).toHaveBeenCalledTimes(1));

        expect(win.webContents.send).toHaveBeenCalledWith('auth:on-session-invalidated', {
            reason: 'session_expired'
        });
        expect(abandonTracking).toHaveBeenCalledTimes(1);
    });

    it('marks the session as rejected when the backend refuses it for good', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        setSyncState.mockReturnValue(trackingSession({ syncState: 'rejected' }));
        upsertTrackingSession.mockResolvedValue({ ok: false, error: { code: 'session_rejected' } });

        const win = createWindow();
        const handlers = await register(win);
        await handlers['tracking:start']({}, VALID_START);

        await vi.waitFor(() =>
            expect(win.webContents.send).toHaveBeenCalledWith(
                'tracking:on-state-changed',
                expect.objectContaining({ syncState: 'rejected' })
            )
        );

        expect(setSyncState).toHaveBeenCalledWith(expect.any(String), 'rejected');
        expect(clearSession).not.toHaveBeenCalled();
        expect(abandonTracking).not.toHaveBeenCalled();
    });

    it('pushes a failed sync state to the renderer without disturbing the session', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        setSyncState.mockReturnValue(trackingSession({ syncState: 'failed' }));
        upsertTrackingSession.mockResolvedValue({ ok: false, error: { code: 'unknown_error' } });

        const win = createWindow();
        const handlers = await register(win);
        await handlers['tracking:start']({}, VALID_START);

        await vi.waitFor(() =>
            expect(win.webContents.send).toHaveBeenCalledWith(
                'tracking:on-state-changed',
                expect.objectContaining({ syncState: 'failed' })
            )
        );

        expect(clearSession).not.toHaveBeenCalled();
        expect(abandonTracking).not.toHaveBeenCalled();
    });
});
