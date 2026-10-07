import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, rmSync } from 'node:fs';

const readSession = vi.fn();
const clearSession = vi.fn();
const startTracking = vi.fn();
const pauseTracking = vi.fn();
const resumeTracking = vi.fn();
const switchTracking = vi.fn();
const abandonTracking = vi.fn();
const discardCurrentSession = vi.fn();
const getTracking = vi.fn();
const setSyncState = vi.fn();
const setTimeEntryId = vi.fn();
const upsertTrackingSession = vi.fn();
const startIdleWatch = vi.fn();
const stopIdleWatch = vi.fn();
const takePendingIdleInstant = vi.fn();
const startCaptureTimer = vi.fn();
const stopCaptureTimer = vi.fn();
const startActivityReportTimer = vi.fn();
const stopActivityReportTimer = vi.fn();
const reportNowFor = vi.fn();
const recordTaskTracked = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue('/tmp/dtt-app-test') }
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('@/main/services/tracking', async () => {
    const actual = await vi.importActual<typeof import('@/main/services/tracking')>(
        '../../src/main/services/tracking'
    );

    return {
        ...actual,
        startTracking: (...args: unknown[]) => startTracking(...args),
        pauseTracking: (...args: unknown[]) => pauseTracking(...args),
        resumeTracking: (...args: unknown[]) => resumeTracking(...args),
        switchTracking: (...args: unknown[]) => switchTracking(...args),
        abandonTracking: (...args: unknown[]) => abandonTracking(...args),
        discardCurrentSession: (...args: unknown[]) => discardCurrentSession(...args),
        getTracking: (...args: unknown[]) => getTracking(...args),
        setSyncState: (...args: unknown[]) => setSyncState(...args),
        setTimeEntryId: (...args: unknown[]) => setTimeEntryId(...args)
    };
});

vi.mock('@/main/services/tracking/api', () => ({
    upsertTrackingSession: (...args: unknown[]) => upsertTrackingSession(...args)
}));

vi.mock('@/main/services/idle', () => ({
    startIdleWatch: (...args: unknown[]) => startIdleWatch(...args),
    stopIdleWatch: (...args: unknown[]) => stopIdleWatch(...args),
    takePendingIdleInstant: (...args: unknown[]) => takePendingIdleInstant(...args)
}));

const IDLE_START = { iso: '2026-09-04T12:55:00.000Z', mono: 500 };

vi.mock('@/main/services/screenshot', () => ({
    startCaptureTimer: (...args: unknown[]) => startCaptureTimer(...args),
    stopCaptureTimer: (...args: unknown[]) => stopCaptureTimer(...args)
}));

vi.mock('@/main/services/activity-report', () => ({
    startActivityReportTimer: (...args: unknown[]) => startActivityReportTimer(...args),
    stopActivityReportTimer: (...args: unknown[]) => stopActivityReportTimer(...args),
    reportNowFor: (...args: unknown[]) => reportNowFor(...args)
}));

vi.mock('@/main/services/recent-tracked-tasks', () => ({
    recordTaskTracked: (...args: unknown[]) => recordTaskTracked(...args)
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
        durationMs: 0,
        runningSince: 1_757_000_000_000,
        runningSinceMono: 1000,
        periods: [{ startedAt: '2026-09-04T13:00:00.000Z', endedAt: null }],
        syncState: 'pending',
        timeEntryId: null,
        ...overrides
    };
}

async function register(win: ReturnType<typeof createWindow>) {
    const { registerTrackingHandlers } = await import('@/main/ipc/tracking');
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
        switchTracking.mockReset();
        abandonTracking.mockReset();
        discardCurrentSession.mockReset();
        getTracking.mockReset();
        setSyncState.mockReset();
        setTimeEntryId.mockReset();
        upsertTrackingSession.mockReset();
        startIdleWatch.mockReset();
        stopIdleWatch.mockReset();
        takePendingIdleInstant.mockReset();
        takePendingIdleInstant.mockReturnValue(null);
        startCaptureTimer.mockReset();
        stopCaptureTimer.mockReset();
        startActivityReportTimer.mockReset();
        stopActivityReportTimer.mockReset();
        reportNowFor.mockReset();
        recordTaskTracked.mockReset();

        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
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
        expect(handlers['tracking:switch']).toBeTypeOf('function');
    });

    it('watches for idleness from the moment tracking starts', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });

        const handlers = await register(createWindow());
        await handlers['tracking:start']({}, VALID_START);

        expect(startIdleWatch).toHaveBeenCalledTimes(1);
    });

    it('records the task as recently tracked once a start succeeds', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });

        const handlers = await register(createWindow());
        await handlers['tracking:start']({}, VALID_START);

        expect(recordTaskTracked).toHaveBeenCalledWith(501);
    });

    it('does not record anything when a start is refused', async () => {
        startTracking.mockReturnValue({ ok: false, error: { code: 'already_tracking' } });

        const handlers = await register(createWindow());
        await handlers['tracking:start']({}, VALID_START);

        expect(recordTaskTracked).not.toHaveBeenCalled();
    });

    it('watches again when the member resumes', async () => {
        resumeTracking.mockReturnValue({ ok: true, value: trackingSession() });

        const handlers = await register(createWindow());
        await handlers['tracking:resume']({});

        expect(startIdleWatch).toHaveBeenCalledTimes(1);
        expect(stopIdleWatch).not.toHaveBeenCalled();
    });

    it('stops watching, and drops any waiting prompt, when the member pauses by hand', async () => {
        pauseTracking.mockReturnValue({ ok: true, value: trackingSession({ status: 'paused' }) });

        const handlers = await register(createWindow());
        await handlers['tracking:pause']({});

        expect(stopIdleWatch).toHaveBeenCalledTimes(1);
        expect(startIdleWatch).not.toHaveBeenCalled();
    });

    it.each(['tracking:pause', 'tracking:resume'])(
        'leaves the watch alone when %s is refused',
        async (channel) => {
            pauseTracking.mockReturnValue({ ok: false, error: { code: 'not_running' } });
            resumeTracking.mockReturnValue({ ok: false, error: { code: 'not_paused' } });

            const handlers = await register(createWindow());
            await handlers[channel]({});

            expect(startIdleWatch).not.toHaveBeenCalled();
            expect(stopIdleWatch).not.toHaveBeenCalled();
        }
    );

    it('pauses at the current instant when no idle prompt is open', async () => {
        pauseTracking.mockReturnValue({ ok: true, value: trackingSession({ status: 'paused' }) });

        const handlers = await register(createWindow());
        await handlers['tracking:pause']({});

        expect(pauseTracking).toHaveBeenCalledWith(undefined);
    });

    it('pauses back at the idle start when the member pauses by hand with the prompt open', async () => {
        takePendingIdleInstant.mockReturnValue(IDLE_START);
        pauseTracking.mockReturnValue({ ok: true, value: trackingSession({ status: 'paused' }) });

        const handlers = await register(createWindow());
        await handlers['tracking:pause']({});

        expect(pauseTracking).toHaveBeenCalledWith(IDLE_START);
    });

    it('cuts the idle stretch out and keeps the clock running when the prompt is dismissed', async () => {
        const win = createWindow();
        const resumed = trackingSession();

        pauseTracking.mockReturnValue({ ok: true, value: trackingSession({ status: 'paused' }) });
        resumeTracking.mockReturnValue({ ok: true, value: resumed });

        await register(win);

        const { excludeIdleSpanFrom } = await import('@/main/ipc/tracking');
        const result = excludeIdleSpanFrom(IDLE_START);

        expect(pauseTracking).toHaveBeenCalledWith(IDLE_START);
        expect(resumeTracking).toHaveBeenCalledTimes(1);
        expect(result).toMatchObject({ ok: true, tracking: { status: 'running' } });
        expect(upsertTrackingSession).toHaveBeenCalledTimes(1);
        expect(stopIdleWatch).not.toHaveBeenCalled();
        expect(stopCaptureTimer).not.toHaveBeenCalled();
        expect(win.webContents.send).toHaveBeenCalledWith(
            'tracking:on-state-changed',
            expect.objectContaining({ status: 'running' })
        );
    });

    it('does not resume when cutting the idle stretch is refused', async () => {
        pauseTracking.mockReturnValue({ ok: false, error: { code: 'not_running' } });

        const { excludeIdleSpanFrom } = await import('@/main/ipc/tracking');

        expect(excludeIdleSpanFrom(IDLE_START)).toEqual({
            ok: false,
            error: { code: 'not_running' }
        });
        expect(resumeTracking).not.toHaveBeenCalled();
    });

    it('pauses at the idle start and drops the watch when the member was not working', async () => {
        pauseTracking.mockReturnValue({ ok: true, value: trackingSession({ status: 'paused' }) });

        const { pauseTrackedSessionAt } = await import('@/main/ipc/tracking');
        const result = pauseTrackedSessionAt(IDLE_START);

        expect(pauseTracking).toHaveBeenCalledWith(IDLE_START);
        expect(takePendingIdleInstant).not.toHaveBeenCalled();
        expect(result.ok).toBe(true);
        expect(stopIdleWatch).toHaveBeenCalledTimes(1);
        expect(stopCaptureTimer).toHaveBeenCalledTimes(1);
        expect(stopActivityReportTimer).toHaveBeenCalledTimes(1);
        expect(startIdleWatch).not.toHaveBeenCalled();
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
                durationMs: 0,
                runningSince: 1_757_000_000_000,
                syncState: 'pending',
                dailyBaselineMs: 0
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

    it('stops watching for idle once the server has refused the session', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        getTracking.mockReturnValue(trackingSession());
        upsertTrackingSession.mockResolvedValue({
            ok: false,
            error: { code: 'session_expired' }
        });

        const handlers = await register(createWindow());
        await handlers['tracking:start']({}, VALID_START);
        await vi.waitFor(() => expect(abandonTracking).toHaveBeenCalledTimes(1));

        expect(stopIdleWatch).toHaveBeenCalledTimes(1);
        expect(stopCaptureTimer).toHaveBeenCalledTimes(1);
        expect(stopActivityReportTimer).toHaveBeenCalledTimes(1);

        expect(stopActivityReportTimer.mock.invocationCallOrder[0]).toBeLessThan(
            abandonTracking.mock.invocationCallOrder[0]
        );
    });

    describe('tracking:switch', () => {
        const CLOSED = trackingSession({
            clientSessionId: 'closed-0000-4000-8000-000000000000',
            status: 'paused',
            durationMs: 30_000,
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

        beforeEach(() => {
            getTracking.mockReturnValue(OPENED);
        });

        it('picks the idle watch back up when the switch follows a manual pause', async () => {
            getTracking.mockReturnValueOnce(trackingSession({ status: 'paused' }));
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(startIdleWatch).toHaveBeenCalledTimes(1);
            expect(startCaptureTimer).toHaveBeenCalledTimes(1);
            expect(startActivityReportTimer).toHaveBeenCalledTimes(1);
        });

        it('closes the previous task at the idle start when switching with the prompt open', async () => {
            getTracking.mockReturnValueOnce(trackingSession());
            takePendingIdleInstant.mockReturnValue(IDLE_START);
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(switchTracking).toHaveBeenCalledWith(VALID_SWITCH, 'member-1', IDLE_START);
        });

        it('keeps the idle prompt when the same task is picked again', async () => {
            getTracking.mockReturnValue(trackingSession());
            takePendingIdleInstant.mockReturnValue(IDLE_START);
            switchTracking.mockReturnValue({
                ok: true,
                value: { closed: null, opened: trackingSession() }
            });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_START);

            expect(takePendingIdleInstant).not.toHaveBeenCalled();
        });

        it('leaves the running watch and the capture interval where they are', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(startIdleWatch).not.toHaveBeenCalled();
            expect(startCaptureTimer).not.toHaveBeenCalled();
            expect(startActivityReportTimer).not.toHaveBeenCalled();
        });

        it('flushes the closed task’s activity window instead of letting the new task absorb it', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(reportNowFor).toHaveBeenCalledWith(CLOSED);
            expect(reportNowFor).not.toHaveBeenCalledWith(OPENED);
        });

        it('does not flush when picking the same task back up (nothing actually closed)', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: null, opened: OPENED } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(reportNowFor).not.toHaveBeenCalled();
        });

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
            expect(switchTracking).not.toHaveBeenCalled();
            expect(upsertTrackingSession).not.toHaveBeenCalled();
        });

        it('returns session_expired without switching when nobody is signed in', async () => {
            readSession.mockReturnValue(null);

            const handlers = await register(createWindow());
            const result = await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
            expect(switchTracking).not.toHaveBeenCalled();
        });

        it('passes the rejection through untouched when nothing is tracking', async () => {
            switchTracking.mockReturnValue({ ok: false, error: { code: 'not_tracking' } });

            const handlers = await register(createWindow());
            const result = await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(result).toEqual({ ok: false, error: { code: 'not_tracking' } });
            expect(upsertTrackingSession).not.toHaveBeenCalled();
        });

        it('records the newly opened task as recently tracked', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(recordTaskTracked).toHaveBeenCalledWith(502);
        });

        it('does not record anything when a switch is refused', async () => {
            switchTracking.mockReturnValue({ ok: false, error: { code: 'not_tracking' } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(recordTaskTracked).not.toHaveBeenCalled();
        });

        it('answers with the opened snapshot and pushes it to the renderer', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });

            const win = createWindow();
            const handlers = await register(win);
            const result = await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(switchTracking).toHaveBeenCalledWith(VALID_SWITCH, 'member-1', undefined);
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
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });
            upsertTrackingSession.mockReturnValue(new Promise(() => {}));

            const handlers = await register(createWindow());
            const result = await handlers['tracking:switch']({}, VALID_SWITCH);

            expect((result as { ok: boolean }).ok).toBe(true);
        });

        it('sends both sessions to the backend, each under its own identity', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(2));

            const sent = upsertTrackingSession.mock.calls.map((call) => call[1]);

            expect(sent).toEqual([
                expect.objectContaining({
                    clientSessionId: 'closed-0000-4000-8000-000000000000',
                    status: 'paused',
                    periods: [
                        {
                            startedAt: '2026-09-04T13:00:00.000Z',
                            endedAt: '2026-09-04T13:00:30.000Z'
                        }
                    ]
                }),
                expect.objectContaining({
                    clientSessionId: 'opened-0000-4000-8000-000000000000',
                    status: 'running'
                })
            ]);
        });

        it('closes the previous session on the server before opening the new one', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(2));

            const [firstCall, secondCall] = upsertTrackingSession.mock.calls;

            expect((firstCall[1] as { clientSessionId: string }).clientSessionId).toBe(
                'closed-0000-4000-8000-000000000000'
            );
            expect((secondCall[1] as { clientSessionId: string }).clientSessionId).toBe(
                'opened-0000-4000-8000-000000000000'
            );
        });

        it('holds the new session back while the close is still in flight', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });
            upsertTrackingSession.mockReturnValueOnce(new Promise(() => {}));

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            await new Promise((resolve) => setTimeout(resolve, 10));

            expect(upsertTrackingSession).toHaveBeenCalledTimes(1);
            expect(
                (upsertTrackingSession.mock.calls[0][1] as { clientSessionId: string })
                    .clientSessionId
            ).toBe('closed-0000-4000-8000-000000000000');
        });

        it('binds the time entry the server opened for the new session', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });
            upsertTrackingSession.mockImplementation((_token: unknown, session: unknown) =>
                Promise.resolve(
                    (session as { status: string }).status === 'paused'
                        ? { ok: true, value: null }
                        : { ok: true, value: 4211 }
                )
            );

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            await vi.waitFor(() => expect(setTimeEntryId).toHaveBeenCalledTimes(2));

            expect(setTimeEntryId).toHaveBeenNthCalledWith(
                1,
                'closed-0000-4000-8000-000000000000',
                null
            );
            expect(setTimeEntryId).toHaveBeenNthCalledWith(
                2,
                'opened-0000-4000-8000-000000000000',
                4211
            );
        });

        it('leaves the new session alone when it is no longer the one being tracked', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });
            getTracking.mockReturnValue(trackingSession({ clientSessionId: 'another-session' }));

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(1));
            await new Promise((resolve) => setTimeout(resolve, 10));

            expect(upsertTrackingSession).toHaveBeenCalledTimes(1);
        });

        it('keeps the warning after the new session syncs when the close never landed', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });
            setSyncState.mockImplementation((_id: unknown, syncState: unknown) => ({
                ...OPENED,
                syncState
            }));
            upsertTrackingSession.mockImplementation((_token: unknown, session: unknown) =>
                Promise.resolve(
                    (session as { status: string }).status === 'paused'
                        ? { ok: false, error: { code: 'unknown_error' } }
                        : { ok: true, value: 4211 }
                )
            );

            const win = createWindow();
            const handlers = await register(win);
            await handlers['tracking:switch']({}, VALID_SWITCH);

            await vi.waitFor(() => expect(setSyncState).toHaveBeenCalledTimes(3));

            expect(setSyncState.mock.calls.map((call) => call[1])).toEqual([
                'failed',
                'synced',
                'failed'
            ]);

            const pushed = win.webContents.send.mock.calls.filter(
                (call: unknown[]) => call[0] === 'tracking:on-state-changed'
            );

            expect(pushed.at(-1)?.[1]).toEqual(expect.objectContaining({ syncState: 'failed' }));
        });

        it('warns on the open session when the closed one fails to reach the server', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });
            setSyncState.mockReturnValue({ ...OPENED, syncState: 'failed' });
            upsertTrackingSession.mockImplementation((_token: unknown, session: unknown) =>
                Promise.resolve(
                    (session as { status: string }).status === 'paused'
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
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });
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

    it('discards the session once rejected, since a rejection is permanent and never syncs', async () => {
        const session = trackingSession();

        startTracking.mockReturnValue({ ok: true, value: session });
        getTracking.mockReturnValue(session);
        setSyncState.mockReturnValue(trackingSession({ syncState: 'rejected' }));
        upsertTrackingSession.mockResolvedValue({ ok: false, error: { code: 'session_rejected' } });

        const win = createWindow();
        const handlers = await register(win);
        await handlers['tracking:start']({}, VALID_START);

        await vi.waitFor(() =>
            expect(discardCurrentSession).toHaveBeenCalledWith(session.clientSessionId)
        );

        expect(stopCaptureTimer).toHaveBeenCalled();
        expect(stopActivityReportTimer).toHaveBeenCalled();
        expect(stopIdleWatch).toHaveBeenCalled();
        expect(win.webContents.send).toHaveBeenLastCalledWith('tracking:on-state-changed', null);

        expect(stopActivityReportTimer.mock.invocationCallOrder[0]).toBeLessThan(
            discardCurrentSession.mock.invocationCallOrder[0]
        );
    });

    it('leaves a rejected background session alone when it is not the live one', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        getTracking.mockReturnValue(trackingSession({ clientSessionId: 'some-other-session' }));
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

        expect(discardCurrentSession).not.toHaveBeenCalled();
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

    it('marks the session pending on failure, and a later retry (heartbeat) succeeds with no further action (DTT-103)', async () => {
        const dbDir = '/tmp/dtt-app-test-dtt103';
        rmSync(dbDir, { recursive: true, force: true });
        mkdirSync(dbDir, { recursive: true });

        const { app } = await import('electron');
        vi.mocked(app.getPath).mockReturnValue(dbDir);

        const actualTracking = await vi.importActual<typeof import('@/main/services/tracking')>(
            '../../src/main/services/tracking'
        );
        startTracking.mockImplementation(
            (...args: Parameters<typeof actualTracking.startTracking>) =>
                actualTracking.startTracking(...args)
        );
        setSyncState.mockImplementation((...args: Parameters<typeof actualTracking.setSyncState>) =>
            actualTracking.setSyncState(...args)
        );

        upsertTrackingSession
            .mockResolvedValueOnce({ ok: false, error: { code: 'unknown_error' } })
            .mockResolvedValueOnce({ ok: true, value: 4110 });

        const win = createWindow();
        const handlers = await register(win);
        await handlers['tracking:start']({}, VALID_START);

        for (let i = 0; i < 5; i += 1) await Promise.resolve();
        expect(upsertTrackingSession).toHaveBeenCalledTimes(1);

        const { getControlQueueState, retryPending } =
            await import('@/main/services/sync/control-queue');

        expect(getControlQueueState()).toBe('pending');

        await retryPending();

        expect(upsertTrackingSession).toHaveBeenCalledTimes(2);
        expect(getControlQueueState()).toBe('idle');
        expect(win.webContents.send).toHaveBeenCalledWith(
            'tracking:on-state-changed',
            expect.objectContaining({ syncState: 'synced' })
        );

        rmSync(dbDir, { recursive: true, force: true });
    });

    it('retries the still-running session from the live state, not a stale closed-period snapshot (DTT-179)', async () => {
        let capturedRetryHandler: ((session: unknown) => Promise<void>) | null = null;

        vi.doMock('@/main/services/sync/control-queue', () => ({
            setRetryHandler: (handler: (session: unknown) => Promise<void>) => {
                capturedRetryHandler = handler;
            }
        }));

        const liveSession = trackingSession({
            status: 'running',
            periods: [{ startedAt: '2026-09-04T13:00:00.000Z', endedAt: null }]
        });
        const staleClosedRowReconstruction = trackingSession({
            status: 'running',
            periods: [
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:00:15.000Z' }
            ]
        });

        getTracking.mockReturnValue(liveSession);
        upsertTrackingSession.mockResolvedValue({ ok: true, value: 4110 });

        await register(createWindow());
        expect(capturedRetryHandler).toBeTypeOf('function');

        await capturedRetryHandler!(staleClosedRowReconstruction);

        expect(upsertTrackingSession).toHaveBeenCalledWith('token-123', liveSession);
    });
});
