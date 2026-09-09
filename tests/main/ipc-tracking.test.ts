import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const startSession = vi.fn();
const pauseSession = vi.fn();
const resumeSession = vi.fn();
const switchSession = vi.fn();
const abandonSession = vi.fn();
const discardSession = vi.fn();
const getSession = vi.fn();
const setSyncState = vi.fn();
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
        startSession: (...args: unknown[]) => startSession(...args),
        pauseSession: (...args: unknown[]) => pauseSession(...args),
        resumeSession: (...args: unknown[]) => resumeSession(...args),
        switchSession: (...args: unknown[]) => switchSession(...args),
        abandonSession: (...args: unknown[]) => abandonSession(...args),
        discardSession: (...args: unknown[]) => discardSession(...args),
        getSession: (...args: unknown[]) => getSession(...args),
        setSyncState: (...args: unknown[]) => setSyncState(...args)
    };
});

vi.mock('../../src/main/services/tracking-api', () => ({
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
        startSession.mockReset();
        pauseSession.mockReset();
        resumeSession.mockReset();
        switchSession.mockReset();
        abandonSession.mockReset();
        discardSession.mockReset();
        getSession.mockReset();
        setSyncState.mockReset();
        upsertTrackingSession.mockReset();

        readSession.mockReturnValue({ token: 'token-123', memberId: 'member-1' });
        getSession.mockReturnValue(null);
        setSyncState.mockReturnValue(null);
        upsertTrackingSession.mockResolvedValue({ ok: true, value: undefined });
    });

    it('registers every tracking channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['tracking:get-state']).toBeTypeOf('function');
        expect(handlers['tracking:start']).toBeTypeOf('function');
        expect(handlers['tracking:pause']).toBeTypeOf('function');
        expect(handlers['tracking:resume']).toBeTypeOf('function');
        expect(handlers['tracking:switch']).toBeTypeOf('function');
        expect(handlers['tracking:discard']).toBeTypeOf('function');
    });

    it('reports no open session at rest without touching the network', async () => {
        const handlers = await register(createWindow());
        const result = await handlers['tracking:get-state']({});

        expect(result).toEqual({ ok: true, tracking: null });
        expect(upsertTrackingSession).not.toHaveBeenCalled();
    });

    it.each([
        ['a missing payload', undefined],
        ['a non-object payload', 'atlas-labs'],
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
        ['an empty task title', { ...VALID_START, taskTitle: '' }],
        ['an over-long task title', { ...VALID_START, taskTitle: 'a'.repeat(256) }],
        ['a non-string task title', { ...VALID_START, taskTitle: null }],
        ['an empty project name', { ...VALID_START, projectName: '' }],
        ['an over-long project name', { ...VALID_START, projectName: 'a'.repeat(256) }]
    ])('rejects %s without opening a session', async (_label, payload) => {
        const handlers = await register(createWindow());
        const result = await handlers['tracking:start']({}, payload);

        expect(result).toEqual({ ok: false, error: { code: 'unknown_error' } });
        expect(startSession).not.toHaveBeenCalled();
        expect(upsertTrackingSession).not.toHaveBeenCalled();
    });

    it('returns session_expired without opening a session when nobody is signed in', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['tracking:start']({}, VALID_START);

        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
        expect(startSession).not.toHaveBeenCalled();
    });

    it('passes a valid payload through and answers with the snapshot', async () => {
        startSession.mockReturnValue({ ok: true, value: trackingSession() });

        const handlers = await register(createWindow());
        const result = await handlers['tracking:start']({}, VALID_START);

        expect(startSession).toHaveBeenCalledWith(VALID_START, 'member-1');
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
        startSession.mockReturnValue({ ok: true, value: trackingSession() });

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
        pauseSession.mockReturnValue({ ok: false, error: { code } });
        resumeSession.mockReturnValue({ ok: false, error: { code } });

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
        startSession.mockReturnValue({ ok: true, value: trackingSession() });

        const handlers = await register(createWindow());
        const result = (await handlers['tracking:start']({}, VALID_START)) as {
            ok: boolean;
            tracking: { syncState: string };
        };

        expect(result.ok).toBe(true);
        expect(result.tracking.syncState).toBe('pending');

        settle({ ok: true, value: undefined });
    });

    it('clears the session and notifies the window when the backend rejects the token', async () => {
        startSession.mockReturnValue({ ok: true, value: trackingSession() });
        getSession.mockReturnValue(trackingSession());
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
        expect(abandonSession).toHaveBeenCalledTimes(1);
    });

    describe('tracking:switch', () => {
        const CLOSED = trackingSession({
            clientSessionId: 'closed-0000-4000-8000-000000000000',
            status: 'stopped',
            endedAt: '2026-09-04T13:00:30.000Z',
            accumulatedMs: 30_000,
            runningSince: null,
            runningSinceMono: null,
            periods: [
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:00:30.000Z' }
            ]
        });
        const OPENED = trackingSession({
            clientSessionId: 'opened-0000-4000-8000-000000000000',
            taskId: 502,
            taskTitle: 'Retry queue',
            startedAt: '2026-09-04T13:00:30.000Z',
            periods: [{ startedAt: '2026-09-04T13:00:30.000Z', endedAt: null }]
        });
        const VALID_SWITCH = { ...VALID_START, taskId: 502, taskTitle: 'Retry queue' };

        it.each([
            ['a missing payload', undefined],
            ['a non-object payload', 'atlas-labs'],
            ['a non-string slug', { ...VALID_SWITCH, organizationSlug: 42 }],
            [
                'a slug with a path traversal segment',
                { ...VALID_SWITCH, organizationSlug: '../me' }
            ],
            ['a zero task id', { ...VALID_SWITCH, taskId: 0 }],
            ['a fractional task id', { ...VALID_SWITCH, taskId: 1.5 }],
            ['an empty task title', { ...VALID_SWITCH, taskTitle: '' }],
            ['an empty project name', { ...VALID_SWITCH, projectName: '' }]
        ])('rejects %s without closing the open session', async (_label, payload) => {
            const handlers = await register(createWindow());
            const result = await handlers['tracking:switch']({}, payload);

            expect(result).toEqual({ ok: false, error: { code: 'unknown_error' } });
            expect(switchSession).not.toHaveBeenCalled();
            expect(upsertTrackingSession).not.toHaveBeenCalled();
        });

        it('returns session_expired without switching when nobody is signed in', async () => {
            readSession.mockReturnValue(null);

            const handlers = await register(createWindow());
            const result = await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
            expect(switchSession).not.toHaveBeenCalled();
        });

        it('passes the rejection through untouched when nothing is tracking', async () => {
            switchSession.mockReturnValue({ ok: false, error: { code: 'not_tracking' } });

            const handlers = await register(createWindow());
            const result = await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(result).toEqual({ ok: false, error: { code: 'not_tracking' } });
            expect(upsertTrackingSession).not.toHaveBeenCalled();
        });

        it('answers with the opened snapshot and pushes it to the renderer', async () => {
            switchSession.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });

            const win = createWindow();
            const handlers = await register(win);
            const result = await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(switchSession).toHaveBeenCalledWith(VALID_SWITCH, 'member-1');
            expect(result).toEqual({
                ok: true,
                tracking: expect.objectContaining({
                    sessionId: 'opened-0000-4000-8000-000000000000',
                    task: { id: 502, title: 'Retry queue', projectName: 'Mobile App' }
                })
            });
            expect(win.webContents.send).toHaveBeenCalledWith(
                'tracking:on-state-changed',
                expect.objectContaining({ sessionId: 'opened-0000-4000-8000-000000000000' })
            );
        });

        it('does not wait for the backend before answering', async () => {
            switchSession.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });
            upsertTrackingSession.mockReturnValue(new Promise(() => {}));

            const handlers = await register(createWindow());
            const result = await handlers['tracking:switch']({}, VALID_SWITCH);

            expect((result as { ok: boolean }).ok).toBe(true);
        });

        it('sends both sessions to the backend, each under its own identity', async () => {
            switchSession.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(2));

            const sent = upsertTrackingSession.mock.calls.map((call) => call[1]);

            expect(sent).toEqual([
                expect.objectContaining({
                    clientSessionId: 'closed-0000-4000-8000-000000000000',
                    status: 'stopped',
                    endedAt: '2026-09-04T13:00:30.000Z'
                }),
                expect.objectContaining({
                    clientSessionId: 'opened-0000-4000-8000-000000000000',
                    status: 'running'
                })
            ]);
        });

        it('warns on the open session when the closed one fails to reach the server', async () => {
            switchSession.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });
            setSyncState.mockReturnValue({ ...OPENED, syncState: 'failed' });
            upsertTrackingSession.mockImplementation((_token: unknown, session: unknown) =>
                Promise.resolve(
                    (session as { status: string }).status === 'stopped'
                        ? { ok: false, error: { code: 'unknown_error' } }
                        : { ok: true, value: undefined }
                )
            );

            const win = createWindow();
            const handlers = await register(win);
            await handlers['tracking:switch']({}, VALID_SWITCH);

            await vi.waitFor(() =>
                expect(setSyncState).toHaveBeenCalledWith(
                    'opened-0000-4000-8000-000000000000',
                    'failed'
                )
            );
            expect(win.webContents.send).toHaveBeenCalledWith(
                'tracking:on-state-changed',
                expect.objectContaining({ syncState: 'failed' })
            );
        });

        it('clears the session and notifies the window when the backend rejects the token', async () => {
            switchSession.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });
            upsertTrackingSession.mockResolvedValue({
                ok: false,
                error: { code: 'session_expired' }
            });

            const win = createWindow();
            const handlers = await register(win);
            await handlers['tracking:switch']({}, VALID_SWITCH);

            await vi.waitFor(() => expect(clearSession).toHaveBeenCalled());
            expect(win.webContents.send).toHaveBeenCalledWith('auth:on-session-invalidated', {
                reason: 'session_expired'
            });
        });
    });

    it('marks the session as rejected when the backend refuses it for good', async () => {
        startSession.mockReturnValue({ ok: true, value: trackingSession() });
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
        expect(discardSession).not.toHaveBeenCalled();
    });

    it('drops the session and its checkpoint when the renderer discards it', async () => {
        const win = createWindow();
        const handlers = await register(win);
        const result = (await handlers['tracking:discard']({})) as {
            ok: boolean;
            tracking: unknown;
        };

        expect(result).toEqual({ ok: true, tracking: null });
        expect(discardSession).toHaveBeenCalledTimes(1);
        expect(abandonSession).not.toHaveBeenCalled();
        expect(win.webContents.send).toHaveBeenCalledWith('tracking:on-state-changed', null);
    });

    it('pushes a failed sync state to the renderer without disturbing the session', async () => {
        startSession.mockReturnValue({ ok: true, value: trackingSession() });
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
        expect(abandonSession).not.toHaveBeenCalled();
    });
});
