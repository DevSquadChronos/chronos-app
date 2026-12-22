import { mkdirSync, rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const startTracking = vi.fn();
const pauseTracking = vi.fn();
const resumeTracking = vi.fn();
const switchTracking = vi.fn();
const stopTracking = vi.fn();
const abandonTracking = vi.fn();
const discardCurrentSession = vi.fn();
const getTracking = vi.fn();
const setSyncState = vi.fn();
const upsertTrackingSession = vi.fn();
const startIdleWatch = vi.fn();
const stopIdleWatch = vi.fn();
const takePendingIdleInstant = vi.fn();
const startCaptureTimer = vi.fn();
const stopCaptureTimer = vi.fn();
const startActivityReportTimer = vi.fn();
const stopActivityReportTimer = vi.fn();
const reportNowFor = vi.fn();
const startTimeReportTimer = vi.fn();
const stopTimeReportTimer = vi.fn();
const reportTimeNowFor = vi.fn();
const recordTaskTracked = vi.fn();
const markPeriodsAccepted = vi.fn();
const markUpsertAccepted = vi.fn();
const getUpsertAcceptedAt = vi.fn();
const getAcceptedClosedPeriods = vi.fn();
const removePeriodsFromCurrentSession = vi.fn();
const setPeriodAdjustments = vi.fn();
const readTimeEntries = vi.fn();
const discardScreenshotSession = vi.fn();
const discardActivitySession = vi.fn();
const discardTimeReportSession = vi.fn();
const setTaskPinned = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue('/tmp/chronos-app-test') }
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
        stopTracking: (...args: unknown[]) => stopTracking(...args),
        abandonTracking: (...args: unknown[]) => abandonTracking(...args),
        discardCurrentSession: (...args: unknown[]) => discardCurrentSession(...args),
        getTracking: (...args: unknown[]) => getTracking(...args),
        setSyncState: (...args: unknown[]) => setSyncState(...args),
        markPeriodsAccepted: (...args: unknown[]) => markPeriodsAccepted(...args),
        markUpsertAccepted: (...args: unknown[]) => markUpsertAccepted(...args),
        getUpsertAcceptedAt: (...args: unknown[]) => getUpsertAcceptedAt(...args),
        getAcceptedClosedPeriods: (...args: unknown[]) => getAcceptedClosedPeriods(...args),
        removePeriodsFromCurrentSession: (...args: unknown[]) =>
            removePeriodsFromCurrentSession(...args),
        setPeriodAdjustments: (...args: unknown[]) => setPeriodAdjustments(...args)
    };
});

vi.mock('@/main/services/task-pins', () => ({
    setTaskPinned: (...args: unknown[]) => setTaskPinned(...args)
}));

vi.mock('@/main/services/time-entries', () => ({
    readTimeEntries: (...args: unknown[]) => readTimeEntries(...args)
}));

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
    stopCaptureTimer: (...args: unknown[]) => stopCaptureTimer(...args),
    discardSessionEntries: (...args: unknown[]) => discardScreenshotSession(...args)
}));

vi.mock('@/main/services/activity-report', () => ({
    startActivityReportTimer: (...args: unknown[]) => startActivityReportTimer(...args),
    stopActivityReportTimer: (...args: unknown[]) => stopActivityReportTimer(...args),
    reportNowFor: (...args: unknown[]) => reportNowFor(...args),
    discardSessionEntries: (...args: unknown[]) => discardActivitySession(...args)
}));

vi.mock('@/main/services/time-report', () => ({
    startTimeReportTimer: (...args: unknown[]) => startTimeReportTimer(...args),
    stopTimeReportTimer: (...args: unknown[]) => stopTimeReportTimer(...args),
    reportNowFor: (...args: unknown[]) => reportTimeNowFor(...args),
    discardSessionEntries: (...args: unknown[]) => discardTimeReportSession(...args)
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
        stopTracking.mockReset();
        abandonTracking.mockReset();
        discardCurrentSession.mockReset();
        getTracking.mockReset();
        setSyncState.mockReset();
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
        startTimeReportTimer.mockReset();
        stopTimeReportTimer.mockReset();
        reportTimeNowFor.mockReset();
        recordTaskTracked.mockReset();
        markPeriodsAccepted.mockReset();
        markUpsertAccepted.mockReset();
        getUpsertAcceptedAt.mockReset();
        getUpsertAcceptedAt.mockReturnValue(null);
        getAcceptedClosedPeriods.mockReset();
        removePeriodsFromCurrentSession.mockReset();
        readTimeEntries.mockReset();
        discardScreenshotSession.mockReset();
        discardActivitySession.mockReset();
        discardTimeReportSession.mockReset();

        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        getTracking.mockReturnValue(null);
        setSyncState.mockReturnValue(null);
        upsertTrackingSession.mockResolvedValue({
            ok: true,
            value: undefined
        });
    });

    it('registers every tracking channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['tracking:get-state']).toBeTypeOf('function');
        expect(handlers['tracking:start']).toBeTypeOf('function');
        expect(handlers['tracking:pause']).toBeTypeOf('function');
        expect(handlers['tracking:resume']).toBeTypeOf('function');
        expect(handlers['tracking:switch']).toBeTypeOf('function');
        expect(handlers['tracking:stop']).toBeTypeOf('function');
    });

    it('asks for a timeline refresh once the backend has had time to record (DTT-211)', async () => {
        vi.useFakeTimers();

        try {
            startTracking.mockReturnValue({ ok: true, value: trackingSession() });

            const win = createWindow();
            const handlers = await register(win);
            await handlers['tracking:start']({}, VALID_START);
            await vi.advanceTimersByTimeAsync(29_999);

            expect(win.webContents.send).not.toHaveBeenCalledWith(
                'time-data:on-changed',
                expect.anything()
            );

            await vi.advanceTimersByTimeAsync(1);

            expect(win.webContents.send).toHaveBeenCalledWith('time-data:on-changed', {
                organizationSlug: 'atlas-labs'
            });
        } finally {
            vi.useRealTimers();
        }
    });

    it('watches for idleness from the moment tracking starts', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });

        const handlers = await register(createWindow());
        await handlers['tracking:start']({}, VALID_START);

        expect(startIdleWatch).toHaveBeenCalledTimes(1);
    });

    it('never pins the task it starts or switches to (DTT-165)', async () => {
        setTaskPinned.mockReset();
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        switchTracking.mockReturnValue({
            ok: true,
            value: {
                closed: trackingSession({ status: 'paused', runningSince: null }),
                opened: trackingSession({ taskId: 502, taskTitle: 'Retry queue' })
            }
        });

        const handlers = await register(createWindow());
        await handlers['tracking:start']({}, VALID_START);
        await handlers['tracking:switch'](
            {},
            { ...VALID_START, taskId: 502, taskTitle: 'Retry queue' }
        );

        expect(setTaskPinned).not.toHaveBeenCalled();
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

    it('startTrackedSession starts every timer and records the task on success', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });

        const { startTrackedSession } = await import('@/main/ipc/tracking');
        const result = startTrackedSession(VALID_START, 'member-1', () => createWindow() as never);

        expect(result.ok).toBe(true);
        expect(startTracking).toHaveBeenCalledWith(VALID_START, 'member-1');
        expect(startCaptureTimer).toHaveBeenCalledTimes(1);
        expect(startActivityReportTimer).toHaveBeenCalledTimes(1);
        expect(startTimeReportTimer).toHaveBeenCalledTimes(1);
        expect(startIdleWatch).toHaveBeenCalledTimes(1);
        expect(recordTaskTracked).toHaveBeenCalledWith(501);
    });

    it('startTrackedSession leaves everything off when the start is refused', async () => {
        startTracking.mockReturnValue({ ok: false, error: { code: 'already_tracking' } });

        const { startTrackedSession } = await import('@/main/ipc/tracking');
        const result = startTrackedSession(VALID_START, 'member-1', () => createWindow() as never);

        expect(result.ok).toBe(false);
        expect(startCaptureTimer).not.toHaveBeenCalled();
        expect(startActivityReportTimer).not.toHaveBeenCalled();
        expect(startTimeReportTimer).not.toHaveBeenCalled();
        expect(startIdleWatch).not.toHaveBeenCalled();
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
        await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(1));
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
        expect(stopTimeReportTimer).toHaveBeenCalledTimes(1);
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
        vi.useFakeTimers();
        vi.setSystemTime(1_757_000_060_000);

        try {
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
        } finally {
            vi.useRealTimers();
        }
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

        settle({ ok: true, value: undefined });
    });

    it('marks the session synced once the backend accepts it, without reading any server field', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        setSyncState.mockReturnValue(trackingSession({ syncState: 'synced' }));
        upsertTrackingSession.mockResolvedValue({ ok: true, value: undefined });

        const win = createWindow();
        const handlers = await register(win);
        await handlers['tracking:start']({}, VALID_START);

        await vi.waitFor(() =>
            expect(setSyncState).toHaveBeenCalledWith(
                '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
                'synced',
                expect.objectContaining({
                    status: 'running',
                    periods: [expect.objectContaining({ endedAt: null })]
                })
            )
        );
        expect(markPeriodsAccepted).not.toHaveBeenCalled();
    });

    it('clears the backoff of a session once the backend accepts its upsert', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        upsertTrackingSession.mockResolvedValue({ ok: true, value: undefined });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);

        const handlers = await register(createWindow());
        const { noteThrottled, isBackedOff } = await import('@/main/services/sync/backoff');
        noteThrottled('0d6d7f8e-1a2b-4c3d-9e0f-112233445566');

        expect(isBackedOff('0d6d7f8e-1a2b-4c3d-9e0f-112233445566')).toBe(true);

        await handlers['tracking:start']({}, VALID_START);

        await vi.waitFor(() =>
            expect(isBackedOff('0d6d7f8e-1a2b-4c3d-9e0f-112233445566')).toBe(false)
        );
    });

    it('keeps the backoff of a session whose upsert fails', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        setSyncState.mockReturnValue(trackingSession({ syncState: 'failed' }));
        upsertTrackingSession.mockResolvedValue({ ok: false, error: { code: 'unknown_error' } });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);

        const handlers = await register(createWindow());
        const { noteThrottled, isBackedOff } = await import('@/main/services/sync/backoff');
        noteThrottled('0d6d7f8e-1a2b-4c3d-9e0f-112233445566');

        await handlers['tracking:start']({}, VALID_START);
        await vi.waitFor(() => expect(setSyncState).toHaveBeenCalledTimes(1));

        expect(isBackedOff('0d6d7f8e-1a2b-4c3d-9e0f-112233445566')).toBe(true);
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
        expect(stopTimeReportTimer).toHaveBeenCalledTimes(1);

        expect(stopActivityReportTimer.mock.invocationCallOrder[0]).toBeLessThan(
            abandonTracking.mock.invocationCallOrder[0]
        );
    });

    describe('tracking:stop (DTT-181)', () => {
        const CLOSED = trackingSession({
            status: 'paused',
            durationMs: 30_000,
            runningSince: null,
            runningSinceMono: null,
            periods: [
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:00:30.000Z' }
            ]
        });

        beforeEach(() => {
            getTracking.mockReturnValue(trackingSession());
            stopTracking.mockReturnValue({ ok: true, value: CLOSED });
        });

        it('stops every tracked timer before ending the session', async () => {
            const order: string[] = [];

            for (const [name, fn] of [
                ['capture', stopCaptureTimer],
                ['activity', stopActivityReportTimer],
                ['time-report', stopTimeReportTimer],
                ['idle', stopIdleWatch]
            ] as const) {
                fn.mockImplementation(() => order.push(name));
            }

            stopTracking.mockImplementation(() => {
                order.push('stop');

                return { ok: true, value: CLOSED };
            });
            const handlers = await register(createWindow());

            await handlers['tracking:stop']({});

            expect(order).toEqual(['capture', 'activity', 'time-report', 'idle', 'stop']);
        });

        it('flushes the reports of the closed running session', async () => {
            const handlers = await register(createWindow());

            await handlers['tracking:stop']({});

            expect(reportNowFor).toHaveBeenCalledWith(CLOSED);
            expect(reportTimeNowFor).toHaveBeenCalledWith(CLOSED);
        });

        it('does not flush again when the session was already paused', async () => {
            getTracking.mockReturnValue(trackingSession({ status: 'paused' }));
            const handlers = await register(createWindow());

            await handlers['tracking:stop']({});

            expect(reportNowFor).not.toHaveBeenCalled();
            expect(reportTimeNowFor).not.toHaveBeenCalled();
        });

        it('answers with no session and pushes null to the renderer', async () => {
            const win = createWindow();
            const handlers = await register(win);

            const result = await handlers['tracking:stop']({}, { ignored: true });

            expect(result).toEqual({ ok: true, tracking: null });
            expect(win.webContents.send).toHaveBeenCalledWith('tracking:on-state-changed', null);
        });

        it('syncs the closed session in the background', async () => {
            const handlers = await register(createWindow());

            await handlers['tracking:stop']({});

            expect(upsertTrackingSession).toHaveBeenCalledWith('token-123', CLOSED);
        });

        it('returns session_expired without stopping when nobody is signed in', async () => {
            readSession.mockReturnValue(null);
            const handlers = await register(createWindow());

            const result = await handlers['tracking:stop']({});

            expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
            expect(stopTracking).not.toHaveBeenCalled();
        });

        it('passes not_tracking through and logs only the code', async () => {
            getTracking.mockReturnValue(null);
            stopTracking.mockReturnValue({ ok: false, error: { code: 'not_tracking' } });
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});
            const win = createWindow();
            const handlers = await register(win);

            const result = await handlers['tracking:stop']({});

            expect(result).toEqual({ ok: false, error: { code: 'not_tracking' } });
            expect(error).toHaveBeenCalledWith('[tracking] stop failed', 'not_tracking');
            expect(win.webContents.send).not.toHaveBeenCalled();
            expect(upsertTrackingSession).not.toHaveBeenCalled();
            error.mockRestore();
        });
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
            expect(startTimeReportTimer).toHaveBeenCalledTimes(1);
        });

        it('leaves the tracked timers off when switching to the task that is already paused', async () => {
            const paused = trackingSession({ status: 'paused', runningSince: null });
            getTracking.mockReturnValue(paused);
            switchTracking.mockReturnValue({ ok: true, value: { closed: null, opened: paused } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, { ...VALID_START, taskId: paused.taskId });

            expect(startCaptureTimer).not.toHaveBeenCalled();
            expect(startIdleWatch).not.toHaveBeenCalled();
            expect(startActivityReportTimer).not.toHaveBeenCalled();
            expect(startTimeReportTimer).not.toHaveBeenCalled();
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
            expect(startTimeReportTimer).not.toHaveBeenCalled();
        });

        it('flushes the closed task’s activity window instead of letting the new task absorb it', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(reportNowFor).toHaveBeenCalledWith(CLOSED);
            expect(reportNowFor).not.toHaveBeenCalledWith(OPENED);
        });

        it('flushes the closed task’s pending tracked-time delta the same way', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: CLOSED, opened: OPENED } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(reportTimeNowFor).toHaveBeenCalledWith(CLOSED);
            expect(reportTimeNowFor).not.toHaveBeenCalledWith(OPENED);
        });

        it('does not flush when picking the same task back up (nothing actually closed)', async () => {
            switchTracking.mockReturnValue({ ok: true, value: { closed: null, opened: OPENED } });

            const handlers = await register(createWindow());
            await handlers['tracking:switch']({}, VALID_SWITCH);

            expect(reportNowFor).not.toHaveBeenCalled();
            expect(reportTimeNowFor).not.toHaveBeenCalled();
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
                        : { ok: true, value: undefined }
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
        expect(stopTimeReportTimer).toHaveBeenCalled();
        expect(stopIdleWatch).toHaveBeenCalled();
        expect(win.webContents.send).toHaveBeenLastCalledWith('tracking:on-state-changed', null);

        expect(stopActivityReportTimer.mock.invocationCallOrder[0]).toBeLessThan(
            discardCurrentSession.mock.invocationCallOrder[0]
        );
    });

    it('purges the queued reports, activity and screenshots of a session the backend rejected', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        getTracking.mockReturnValue(trackingSession());
        upsertTrackingSession.mockResolvedValue({ ok: false, error: { code: 'session_rejected' } });

        const handlers = await register(createWindow());
        await handlers['tracking:start']({}, VALID_START);

        await vi.waitFor(() => expect(discardTimeReportSession).toHaveBeenCalledTimes(1));

        const id = '0d6d7f8e-1a2b-4c3d-9e0f-112233445566';

        expect(discardTimeReportSession).toHaveBeenCalledWith(id);
        expect(discardActivitySession).toHaveBeenCalledWith(id);
        expect(discardScreenshotSession).toHaveBeenCalledWith(id);
        expect(stopTimeReportTimer.mock.invocationCallOrder[0]).toBeLessThan(
            discardTimeReportSession.mock.invocationCallOrder[0]
        );
    });

    it('purges the dependents of a rejected background session too', async () => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        getTracking.mockReturnValue(trackingSession({ clientSessionId: 'some-other-session' }));
        upsertTrackingSession.mockResolvedValue({ ok: false, error: { code: 'session_rejected' } });

        const handlers = await register(createWindow());
        await handlers['tracking:start']({}, VALID_START);

        await vi.waitFor(() => expect(discardTimeReportSession).toHaveBeenCalledTimes(1));

        expect(discardTimeReportSession).toHaveBeenCalledWith(
            '0d6d7f8e-1a2b-4c3d-9e0f-112233445566'
        );
    });

    describe('a session whose project was archived (DTT-337)', () => {
        it('stops and discards the live session like any rejection', async () => {
            const session = trackingSession();

            startTracking.mockReturnValue({ ok: true, value: session });
            getTracking.mockReturnValue(session);
            setSyncState.mockReturnValue(trackingSession({ syncState: 'rejected' }));
            upsertTrackingSession.mockResolvedValue({
                ok: false,
                error: { code: 'project_archived' }
            });

            const win = createWindow();
            const handlers = await register(win);
            await handlers['tracking:start']({}, VALID_START);

            await vi.waitFor(() =>
                expect(discardCurrentSession).toHaveBeenCalledWith(session.clientSessionId)
            );

            expect(stopCaptureTimer).toHaveBeenCalled();
            expect(stopActivityReportTimer).toHaveBeenCalled();
            expect(stopTimeReportTimer).toHaveBeenCalled();
            expect(stopIdleWatch).toHaveBeenCalled();
            expect(setSyncState).toHaveBeenCalledWith(session.clientSessionId, 'rejected');
        });

        it('keeps the queued activity and screenshots so the time before the archive keeps them', async () => {
            const session = trackingSession();

            startTracking.mockReturnValue({ ok: true, value: session });
            getTracking.mockReturnValue(session);
            upsertTrackingSession.mockResolvedValue({
                ok: false,
                error: { code: 'project_archived' }
            });

            const handlers = await register(createWindow());
            await handlers['tracking:start']({}, VALID_START);

            await vi.waitFor(() => expect(discardCurrentSession).toHaveBeenCalled());

            expect(discardActivitySession).not.toHaveBeenCalled();
            expect(discardScreenshotSession).not.toHaveBeenCalled();
        });

        it('tells the renderer and refreshes the task list', async () => {
            const session = trackingSession();

            startTracking.mockReturnValue({ ok: true, value: session });
            getTracking.mockReturnValue(session);
            upsertTrackingSession.mockResolvedValue({
                ok: false,
                error: { code: 'project_archived' }
            });

            const win = createWindow();
            const handlers = await register(win);
            await handlers['tracking:start']({}, VALID_START);

            await vi.waitFor(() =>
                expect(win.webContents.send).toHaveBeenCalledWith(
                    'tracking:on-project-archived',
                    null
                )
            );

            expect(win.webContents.send).toHaveBeenCalledWith('time-data:on-changed', {
                organizationSlug: 'atlas-labs'
            });
        });

        it('on a switch, rejects only the closed session and keeps the one just opened', async () => {
            const closed = trackingSession({
                clientSessionId: 'closed-0000-4000-8000-000000000000',
                status: 'paused',
                runningSince: null,
                runningSinceMono: null,
                periods: [
                    { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:00:30.000Z' }
                ]
            });
            const opened = trackingSession({
                clientSessionId: 'opened-0000-4000-8000-000000000000',
                taskId: 502,
                taskTitle: 'Retry queue',
                startedAt: '2026-09-04T13:00:30.000Z',
                periods: [{ startedAt: '2026-09-04T13:00:30.000Z', endedAt: null }]
            });

            getTracking.mockReturnValue(opened);
            switchTracking.mockReturnValue({ ok: true, value: { closed, opened } });
            upsertTrackingSession
                .mockResolvedValueOnce({ ok: false, error: { code: 'project_archived' } })
                .mockResolvedValue({ ok: true, value: undefined });

            const handlers = await register(createWindow());
            await handlers['tracking:switch'](
                {},
                { ...VALID_START, taskId: 502, taskTitle: 'Retry queue' }
            );

            await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(2));
            await new Promise((resolve) => setTimeout(resolve, 10));

            expect(discardCurrentSession).not.toHaveBeenCalled();
            expect(setSyncState).toHaveBeenCalledWith(closed.clientSessionId, 'rejected');
            expect(setSyncState).not.toHaveBeenCalledWith(opened.clientSessionId, 'rejected');
            expect(setSyncState).toHaveBeenCalledWith(
                opened.clientSessionId,
                'synced',
                expect.objectContaining({
                    status: 'running',
                    periods: [expect.objectContaining({ endedAt: null })]
                })
            );
        });
    });

    it.each([
        ['a retryable failure', { code: 'unknown_error' }],
        ['an expired token', { code: 'session_expired' }]
    ])('keeps the queued dependents on %s', async (_label, error) => {
        startTracking.mockReturnValue({ ok: true, value: trackingSession() });
        getTracking.mockReturnValue(trackingSession());
        upsertTrackingSession.mockResolvedValue({ ok: false, error });

        const handlers = await register(createWindow());
        await handlers['tracking:start']({}, VALID_START);
        await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(1));
        await new Promise((resolve) => setTimeout(resolve, 10));

        expect(discardTimeReportSession).not.toHaveBeenCalled();
        expect(discardActivitySession).not.toHaveBeenCalled();
        expect(discardScreenshotSession).not.toHaveBeenCalled();
    });

    describe('upserts of one session', () => {
        function deferred() {
            let settle: (value: unknown) => void = () => {};
            const promise = new Promise((resolve) => {
                settle = resolve;
            });

            return { promise, settle };
        }

        it('never overlap: the second waits for the first to finish', async () => {
            const first = deferred();
            const paused = trackingSession({ status: 'paused', runningSince: null });

            pauseTracking.mockReturnValue({ ok: true, value: paused });
            resumeTracking.mockReturnValue({ ok: true, value: trackingSession() });
            upsertTrackingSession
                .mockReturnValueOnce(first.promise)
                .mockResolvedValue({ ok: true, value: undefined });

            const handlers = await register(createWindow());
            await handlers['tracking:pause']({});
            await handlers['tracking:resume']({});
            await new Promise((resolve) => setTimeout(resolve, 10));

            expect(upsertTrackingSession).toHaveBeenCalledTimes(1);

            first.settle({ ok: true, value: undefined });

            await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(2));
        });

        it('send the state current when their turn comes', async () => {
            const first = deferred();
            const live = trackingSession({ status: 'paused', runningSince: null });

            pauseTracking.mockReturnValue({ ok: true, value: live });
            resumeTracking.mockReturnValue({ ok: true, value: live });
            upsertTrackingSession
                .mockReturnValueOnce(first.promise)
                .mockResolvedValue({ ok: true, value: undefined });

            const handlers = await register(createWindow());
            await handlers['tracking:pause']({});
            await handlers['tracking:resume']({});

            live.status = 'running';
            first.settle({ ok: true, value: undefined });

            await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(2));

            expect((upsertTrackingSession.mock.calls[1][1] as { status: string }).status).toBe(
                'running'
            );
        });

        it('still go out after an earlier one failed', async () => {
            pauseTracking.mockReturnValue({ ok: true, value: trackingSession() });
            resumeTracking.mockReturnValue({ ok: true, value: trackingSession() });
            upsertTrackingSession
                .mockResolvedValueOnce({ ok: false, error: { code: 'unknown_error' } })
                .mockResolvedValue({ ok: true, value: undefined });

            const handlers = await register(createWindow());
            await handlers['tracking:pause']({});
            await handlers['tracking:resume']({});

            await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(2));
        });

        it('of different sessions do not wait for each other', async () => {
            const first = deferred();

            pauseTracking.mockReturnValue({
                ok: true,
                value: trackingSession({ clientSessionId: 'session-a' })
            });
            resumeTracking.mockReturnValue({
                ok: true,
                value: trackingSession({ clientSessionId: 'session-b' })
            });
            upsertTrackingSession
                .mockReturnValueOnce(first.promise)
                .mockResolvedValue({ ok: true, value: undefined });

            const handlers = await register(createWindow());
            await handlers['tracking:pause']({});
            await handlers['tracking:resume']({});

            await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(2));
        });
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
        const dbDir = '/tmp/chronos-app-test-dtt103';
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
        getTracking.mockImplementation(() => actualTracking.getTracking());

        upsertTrackingSession
            .mockResolvedValueOnce({ ok: false, error: { code: 'unknown_error' } })
            .mockResolvedValueOnce({ ok: true, value: undefined });

        const win = createWindow();
        const handlers = await register(win);
        await handlers['tracking:start']({}, VALID_START);

        for (let i = 0; i < 5; i += 1) {
            await Promise.resolve();
        }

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
        upsertTrackingSession.mockResolvedValue({
            ok: true,
            value: undefined
        });

        await register(createWindow());
        expect(capturedRetryHandler).toBeTypeOf('function');

        await capturedRetryHandler!(staleClosedRowReconstruction);

        expect(upsertTrackingSession).toHaveBeenCalledWith('token-123', liveSession);
    });
});

describe('tracking IPC: periods the backend accepted (DTT-164)', () => {
    beforeEach(() => {
        vi.resetModules();

        for (const mock of [
            readSession,
            clearSession,
            startTracking,
            getTracking,
            setSyncState,
            upsertTrackingSession,
            discardCurrentSession,
            markPeriodsAccepted,
            markUpsertAccepted,
            getUpsertAcceptedAt,
            getAcceptedClosedPeriods,
            removePeriodsFromCurrentSession,
            setPeriodAdjustments,
            readTimeEntries
        ]) {
            mock.mockReset();
        }

        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        getTracking.mockReturnValue(null);
        setSyncState.mockReturnValue(null);
        getUpsertAcceptedAt.mockReturnValue(null);
        upsertTrackingSession.mockResolvedValue({
            ok: true,
            value: undefined
        });
        setPeriodAdjustments.mockReturnValue(false);
    });

    const FIRST = { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:01:00.000Z' };

    describe('reconcileTrackedPeriods', () => {
        const SECOND = {
            startedAt: '2026-09-04T13:01:10.000Z',
            endedAt: '2026-09-04T13:01:40.000Z'
        };
        const THIRD = {
            startedAt: '2026-09-04T13:01:45.000Z',
            endedAt: '2026-09-04T13:02:05.000Z'
        };

        function entry(startedAt: string, id = 1, trackedSeconds = 30) {
            return {
                id,
                startedAt,
                endedAt: null,
                trackedSeconds,
                project: { id: 2, name: 'Mobile App' },
                task: { id: 501, title: 'Offline sync' }
            };
        }

        function arrange(overrides: { entries?: unknown[]; remaining?: number } = {}) {
            vi.useFakeTimers();
            vi.setSystemTime(new Date(2026, 8, 4, 12, 0, 0));

            const session = trackingSession({
                status: 'paused',
                syncState: 'synced',
                runningSince: null,
                runningSinceMono: null,
                durationMs: 110_000,
                periods: [FIRST, SECOND, THIRD]
            });

            getTracking.mockReturnValue(session);
            getAcceptedClosedPeriods.mockReturnValue({
                sessionId: session.clientSessionId,
                periods: [
                    { ...FIRST, timeEntryId: 1 },
                    { ...SECOND, timeEntryId: 2 },
                    { ...THIRD, timeEntryId: 3 }
                ]
            });
            removePeriodsFromCurrentSession.mockReturnValue({
                removedMs: 30_000,
                remainingPeriods: overrides.remaining ?? 2
            });
            readTimeEntries.mockResolvedValue({
                ok: true,
                value: overrides.entries ?? [entry(FIRST.startedAt, 1), entry(THIRD.startedAt, 3)]
            });

            return session;
        }

        async function run(slug: string | null = 'atlas-labs', win = createWindow()) {
            const { reconcileTrackedPeriods } = await import('@/main/ipc/tracking');

            await reconcileTrackedPeriods(() => win as never, slug);

            return win;
        }

        afterEach(() => {
            vi.useRealTimers();
            vi.restoreAllMocks();
        });

        it('reads the entries of the tracked organization with the session token', async () => {
            arrange();

            await run();

            expect(readTimeEntries).toHaveBeenCalledTimes(1);
            expect(readTimeEntries).toHaveBeenCalledWith('token-123', 'atlas-labs');
        });

        it('removes the accepted period whose entry is gone and pushes the snapshot', async () => {
            const session = arrange();

            const win = await run();

            expect(removePeriodsFromCurrentSession).toHaveBeenCalledWith(
                session.clientSessionId,
                new Set([SECOND.startedAt])
            );
            expect(win.webContents.send).toHaveBeenCalledTimes(1);
            expect(win.webContents.send).toHaveBeenCalledWith(
                'tracking:on-state-changed',
                expect.objectContaining({ sessionId: session.clientSessionId })
            );
            expect(discardCurrentSession).not.toHaveBeenCalled();
        });

        it.each([['atlas-labs'], [null]])('reconciles for the change slug %s', async (slug) => {
            arrange();

            await run(slug);

            expect(removePeriodsFromCurrentSession).toHaveBeenCalledTimes(1);
        });

        it('does nothing for a change in another organization', async () => {
            arrange();

            const win = await run('other-org');

            expect(readTimeEntries).not.toHaveBeenCalled();
            expect(win.webContents.send).not.toHaveBeenCalled();
        });

        it('does nothing when nothing is being tracked', async () => {
            arrange();
            getTracking.mockReturnValue(null);

            await run();

            expect(readTimeEntries).not.toHaveBeenCalled();
        });

        it.each([
            ['no period was acknowledged', null],
            ['an empty list was acknowledged', { sessionId: 'x', periods: [] }]
        ])('removes nothing when %s', async (_name, accepted) => {
            const session = arrange();
            getAcceptedClosedPeriods.mockReturnValue(
                accepted && { ...accepted, sessionId: session.clientSessionId }
            );

            await run();

            expect(removePeriodsFromCurrentSession).not.toHaveBeenCalled();
            expect(setPeriodAdjustments).not.toHaveBeenCalled();
        });

        it('removes nothing when the acknowledgements belong to another session', async () => {
            arrange();
            getAcceptedClosedPeriods.mockReturnValue({
                sessionId: 'another-session',
                periods: [
                    { ...FIRST, timeEntryId: 1 },
                    { ...SECOND, timeEntryId: 2 }
                ]
            });

            await run();

            expect(removePeriodsFromCurrentSession).not.toHaveBeenCalled();
        });

        it('learns the entry of each closed period from the entries it reads', async () => {
            const session = arrange();

            await run();

            expect(markPeriodsAccepted).toHaveBeenCalledWith(session.clientSessionId, [
                { startedAt: FIRST.startedAt, timeEntryId: 1 },
                { startedAt: THIRD.startedAt, timeEntryId: 3 }
            ]);
            expect(markPeriodsAccepted.mock.invocationCallOrder[0]).toBeLessThan(
                getAcceptedClosedPeriods.mock.invocationCallOrder[0]
            );
        });

        it('learns nothing for a period the backend has not recorded yet', async () => {
            const session = arrange({ entries: [] });

            await run();

            expect(markPeriodsAccepted).toHaveBeenCalledWith(session.clientSessionId, []);
        });

        it('does not learn anything when the entries cannot be read', async () => {
            arrange();
            readTimeEntries.mockResolvedValue({ ok: false, error: { code: 'network_error' } });

            await run();

            expect(markPeriodsAccepted).not.toHaveBeenCalled();
        });

        it('waits until the session has synced', async () => {
            const session = arrange();
            getTracking.mockReturnValue({ ...session, syncState: 'pending' });

            await run();

            expect(readTimeEntries).not.toHaveBeenCalled();
        });

        it('waits until the backend had time to record the last accepted upsert', async () => {
            const session = arrange();
            getUpsertAcceptedAt.mockReturnValue(Date.now() - 29_999);

            await run();

            expect(getUpsertAcceptedAt).toHaveBeenCalledWith(session.clientSessionId);
            expect(readTimeEntries).not.toHaveBeenCalled();
        });

        it('reconciles once the backend had time to record the last accepted upsert', async () => {
            arrange();
            getUpsertAcceptedAt.mockReturnValue(Date.now() - 30_000);

            await run();

            expect(readTimeEntries).toHaveBeenCalledTimes(1);
        });

        it('has nothing to reconcile before a period has closed', async () => {
            const session = arrange();
            getTracking.mockReturnValue({ ...session, periods: [{ ...FIRST, endedAt: null }] });

            await run();

            expect(readTimeEntries).not.toHaveBeenCalled();
        });

        it('reconciles once, 30 seconds after the backend accepted an upsert', async () => {
            const session = arrange();
            startTracking.mockReturnValue({ ok: true, value: session });

            const handlers = await register(createWindow());
            await handlers['tracking:start']({}, VALID_START);
            await vi.advanceTimersByTimeAsync(29_999);

            expect(markUpsertAccepted).toHaveBeenCalledWith(session.clientSessionId);
            expect(readTimeEntries).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(1);

            expect(readTimeEntries).toHaveBeenCalledTimes(1);
        });

        it('pushes the reconcile back when another upsert is accepted meanwhile', async () => {
            const session = arrange();
            startTracking.mockReturnValue({ ok: true, value: session });
            pauseTracking.mockReturnValue({ ok: true, value: session });

            const handlers = await register(createWindow());
            await handlers['tracking:start']({}, VALID_START);
            await vi.advanceTimersByTimeAsync(20_000);
            await handlers['tracking:pause']({});
            await vi.advanceTimersByTimeAsync(29_999);

            expect(readTimeEntries).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(1);

            expect(readTimeEntries).toHaveBeenCalledTimes(1);
        });

        it('does not reconcile after a failed upsert', async () => {
            const session = arrange();
            startTracking.mockReturnValue({ ok: true, value: session });
            upsertTrackingSession.mockResolvedValue({
                ok: false,
                error: { code: 'unknown_error' }
            });

            const handlers = await register(createWindow());
            await handlers['tracking:start']({}, VALID_START);
            await vi.advanceTimersByTimeAsync(60_000);

            expect(markUpsertAccepted).not.toHaveBeenCalled();
            expect(readTimeEntries).not.toHaveBeenCalled();
        });

        it('removes nothing when the entries cannot be read', async () => {
            arrange();
            readTimeEntries.mockResolvedValue({ ok: false, error: { code: 'network_error' } });

            const win = await run();

            expect(removePeriodsFromCurrentSession).not.toHaveBeenCalled();
            expect(win.webContents.send).not.toHaveBeenCalled();
        });

        it('removes nothing when the backend answered with its full page of entries', async () => {
            arrange({
                entries: Array.from({ length: 500 }, (_, index) =>
                    entry(
                        `2026-09-04T09:${String(index % 60).padStart(2, '0')}:00.000Z`,
                        index + 10
                    )
                )
            });

            await run();

            expect(removePeriodsFromCurrentSession).not.toHaveBeenCalled();
        });

        it('removes nothing when the session changed while the entries were being read', async () => {
            arrange();
            readTimeEntries.mockImplementation(async () => {
                getTracking.mockReturnValue(trackingSession({ clientSessionId: 'switched-to' }));

                return { ok: true, value: [] };
            });

            await run();

            expect(removePeriodsFromCurrentSession).not.toHaveBeenCalled();
        });

        it('adopts the seconds the backend counts for an accepted period and pushes the snapshot', async () => {
            const session = arrange({
                entries: [
                    entry(FIRST.startedAt, 1, 30),
                    entry(SECOND.startedAt, 2, 30),
                    entry(THIRD.startedAt, 3, 20)
                ]
            });
            setPeriodAdjustments.mockReturnValue(true);

            const win = await run();

            expect(setPeriodAdjustments).toHaveBeenCalledWith(
                session.clientSessionId,
                new Map([[FIRST.startedAt, 30_000]])
            );
            expect(removePeriodsFromCurrentSession).not.toHaveBeenCalled();
            expect(win.webContents.send).toHaveBeenCalledTimes(1);
            expect(win.webContents.send).toHaveBeenCalledWith(
                'tracking:on-state-changed',
                expect.objectContaining({ sessionId: session.clientSessionId })
            );
        });

        it('pushes nothing when the adjustments did not change', async () => {
            arrange({
                entries: [
                    entry(FIRST.startedAt, 1, 30),
                    entry(SECOND.startedAt, 2, 30),
                    entry(THIRD.startedAt, 3, 20)
                ]
            });
            setPeriodAdjustments.mockReturnValue(false);

            const win = await run();

            expect(win.webContents.send).not.toHaveBeenCalled();
        });

        it('leaves out the periods that are being removed when it works out adjustments', async () => {
            const session = arrange();

            await run();

            expect(setPeriodAdjustments).toHaveBeenCalledWith(
                session.clientSessionId,
                new Map([
                    [FIRST.startedAt, 30_000],
                    [THIRD.startedAt, -10_000]
                ])
            );
        });

        it('makes no adjustment when the entries cannot be read', async () => {
            arrange();
            readTimeEntries.mockResolvedValue({ ok: false, error: { code: 'network_error' } });

            await run();

            expect(setPeriodAdjustments).not.toHaveBeenCalled();
        });

        it('keeps a period whose entry still exists after an admin moved its start', async () => {
            arrange({
                entries: [
                    entry('2026-09-04T08:00:00.000Z', 1),
                    entry('2026-09-04T08:30:00.000Z', 2),
                    entry(THIRD.startedAt, 3)
                ]
            });

            await run();

            expect(removePeriodsFromCurrentSession).not.toHaveBeenCalled();
        });

        it('changes nothing when every accepted period still has its entry', async () => {
            arrange({
                entries: [
                    entry(FIRST.startedAt),
                    entry(SECOND.startedAt, 2),
                    entry(THIRD.startedAt, 3)
                ]
            });

            const win = await run();

            expect(removePeriodsFromCurrentSession).not.toHaveBeenCalled();
            expect(win.webContents.send).not.toHaveBeenCalled();
        });

        it('ends the session after pushing the empty snapshot when no period is left', async () => {
            const session = arrange({ entries: [], remaining: 0 });

            const win = await run();

            const sent = vi.mocked(win.webContents.send).mock.calls;

            expect(sent).toHaveLength(2);
            expect(sent[0][1]).not.toBeNull();
            expect(sent[1]).toEqual(['tracking:on-state-changed', null]);
            expect(discardCurrentSession).toHaveBeenCalledWith(session.clientSessionId);

            const [firstSend, secondSend] = vi.mocked(win.webContents.send).mock
                .invocationCallOrder;
            const discardedAt = discardCurrentSession.mock.invocationCallOrder[0];

            expect(firstSend).toBeLessThan(discardedAt);
            expect(discardedAt).toBeLessThan(secondSend);
        });

        it('never rejects, even when the read throws', async () => {
            arrange();
            vi.spyOn(console, 'error').mockImplementation(() => {});
            readTimeEntries.mockRejectedValue(new Error('socket hang up'));

            await expect(run()).resolves.toBeDefined();
            expect(removePeriodsFromCurrentSession).not.toHaveBeenCalled();
        });

        it('does not log the removed periods', async () => {
            arrange();
            const log = vi.spyOn(console, 'log').mockImplementation(() => {});

            await run();

            expect(log).not.toHaveBeenCalled();
        });
    });
});
