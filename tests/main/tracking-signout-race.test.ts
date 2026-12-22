import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DB_DIR = '/tmp/dtt-app-test-tracking-signout-race';
const DB_PATH = join(DB_DIR, 'chronos.sqlite3');

const state = vi.hoisted(() => ({
    stored: null as { token: string; userId: string } | null,
    signInAs: null as { token: string; userId: string } | null,
    idleStart: null as { iso: string; mono: number } | null
}));

const stopIdleWatch = vi.fn();
const stopTimeReportTimer = vi.fn();
const stopActivityReportTimer = vi.fn();
const stopCaptureTimer = vi.fn();

const upsertTrackingSession = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(DB_DIR) }
}));

vi.mock('@/main/services/storage', () => ({
    readSession: () => state.stored,
    clearSession: () => {
        state.stored = null;
    },
    writeSession: (value: { token: string; userId: string }) => {
        state.stored = value;

        return true;
    }
}));

vi.mock('@/main/services/tracking/api', () => ({
    upsertTrackingSession: (...args: unknown[]) => upsertTrackingSession(...args)
}));

vi.mock('@/main/services/idle', () => ({
    applyPersistedIdleEpisode: vi.fn(),
    startIdleWatch: vi.fn(),
    stopIdleWatch: () => {
        state.idleStart = null;
        stopIdleWatch();
    },
    takePendingIdleInstant: () => {
        const at = state.idleStart;
        state.idleStart = null;

        return at;
    }
}));

vi.mock('@/main/services/screenshot', () => ({
    discardQueue: vi.fn(),
    discardSessionEntries: vi.fn(),
    countQueue: () => 0,
    retryQueuedUploads: vi.fn().mockResolvedValue(undefined),
    startCaptureTimer: vi.fn(),
    stopCaptureTimer: () => stopCaptureTimer()
}));

vi.mock('@/main/services/activity-report', () => ({
    discardQueue: vi.fn(),
    discardSessionEntries: vi.fn(),
    countQueue: () => 0,
    reportNowFor: vi.fn(),
    retryQueuedUploads: vi.fn().mockResolvedValue(undefined),
    startActivityReportTimer: vi.fn(),
    stopActivityReportTimer: () => stopActivityReportTimer()
}));

vi.mock('@/main/services/time-report', () => ({
    discardSessionEntries: vi.fn(),
    reportNowFor: vi.fn(),
    startTimeReportTimer: vi.fn(),
    stopTimeReportTimer: () => stopTimeReportTimer()
}));

vi.mock('@/main/services/recent-tracked-tasks', () => ({ recordTaskTracked: vi.fn() }));
vi.mock('@/main/services/time-entries', () => ({ readTimeEntries: vi.fn() }));
vi.mock('@/main/services/active-organization', () => ({ setActiveOrganizationSlug: vi.fn() }));
vi.mock('@/main/services/auth', () => ({
    exchangeAuthorizationCode: vi.fn(async () => ({ ok: true, value: state.signInAs })),
    revokeSession: vi.fn().mockResolvedValue(undefined),
    toSessionSummary: vi.fn(() => ({})),
    validateSession: vi.fn()
}));
vi.mock('@/main/services/calendar-events', () => ({ forgetKnownCalendarEvents: vi.fn() }));
vi.mock('@/main/services/chronos-sso', () => ({
    cancelSignIn: vi.fn(),
    startSignIn: vi.fn(async () => ({ kind: 'code', code: 'code', codeVerifier: 'verifier' }))
}));
vi.mock('@/main/services/effective-timezone', () => ({ clearEffectiveTimezone: vi.fn() }));
vi.mock('@/main/services/git-remotes/queue', () => ({
    countPendingEvents: () => 0,
    discardAll: vi.fn(),
    flushGitRemoteQueue: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('@/main/services/language-sync', () => ({
    syncLanguage: vi.fn().mockResolvedValue(undefined),
    syncLanguageIfStale: vi.fn()
}));
vi.mock('@/main/services/live-updates', () => ({
    reconcileLiveConnection: vi.fn(),
    stopLiveConnection: vi.fn()
}));
vi.mock('@/main/services/monitoring', () => ({
    reconcileMonitoring: vi.fn().mockResolvedValue(undefined),
    stopMonitoring: vi.fn()
}));
vi.mock('@/main/services/monitoring-settings', () => ({ clearMonitoringSettings: vi.fn() }));
vi.mock('@/main/services/suspicious-activity/queue', () => ({
    countPendingOccurrences: () => 0,
    discardAll: vi.fn(),
    flushSuspiciousActivityQueue: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('@/main/services/sync/heartbeat', () => ({ isOnline: () => true }));
vi.mock('@/main/services/timebox', () => ({ forgetTimeboxState: vi.fn() }));
vi.mock('@/main/services/track-reminder', () => ({
    forgetTrackReminderState: vi.fn(),
    startTrackReminder: vi.fn(),
    stopTrackReminder: vi.fn()
}));
vi.mock('@/main/services/track-reminder/preferences', () => ({
    syncTrackReminderPreferences: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('@/main/services/usb/queue', () => ({
    countPendingEvents: () => 0,
    discardAll: vi.fn(),
    flushUsbQueue: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('@/main/services/workspace', () => ({ forgetKnownOrganizations: vi.fn() }));

function removeDbFiles() {
    for (const suffix of ['', '-wal', '-shm']) {
        rmSync(`${DB_PATH}${suffix}`, { force: true });
    }
}

function deferred<T>() {
    let settle: (value: T) => void = () => {};
    const promise = new Promise<T>((resolve) => {
        settle = resolve;
    });

    return { promise, settle };
}

function flush() {
    return new Promise((resolve) => setTimeout(resolve, 20));
}

const ACCEPTED = { ok: true, value: undefined };
const FAILED = { ok: false, error: { code: 'unknown_error' } };
const EXPIRED = { ok: false, error: { code: 'session_expired' } };
const REJECTED = { ok: false, error: { code: 'session_rejected' } };

const MEMBER_1 = { token: 'token-member-1', userId: 'member-1' };
const MEMBER_2 = { token: 'token-member-2', userId: 'member-2' };

const TASK_A = {
    organizationSlug: 'atlas-labs',
    taskId: 501,
    taskTitle: 'Offline sync',
    projectName: 'Mobile App'
};

const TASK_B = {
    organizationSlug: 'atlas-labs',
    taskId: 502,
    taskTitle: 'Release notes',
    projectName: 'Mobile App'
};

interface SessionRow {
    client_session_id: string;
    user_id: string;
    status: string;
    sync_state: string;
    is_current: number;
    periods_json: string;
}

function fakeServer(fallback: unknown) {
    const answers: Promise<unknown>[] = [];
    const accepted = new Map<string, { status: string; periods: string }>();
    const calls: { token: string; clientSessionId: string; status: string }[] = [];

    upsertTrackingSession.mockImplementation(
        (
            token: string,
            session: {
                clientSessionId: string;
                userId: string;
                status: string;
                periods: { endedAt: string | null }[];
            }
        ) => {
            const sent = { status: session.status, periods: JSON.stringify(session.periods) };
            const open = session.periods.some((period) => period.endedAt === null);

            calls.push({ token, clientSessionId: session.clientSessionId, status: session.status });

            if (token !== `token-${session.userId}` || (session.status === 'running' && !open)) {
                return Promise.resolve(REJECTED);
            }

            return (answers.shift() ?? Promise.resolve(fallback)).then((outcome) => {
                if ((outcome as { ok: boolean }).ok) {
                    accepted.set(session.clientSessionId, sent);
                }

                return outcome;
            });
        }
    );

    return {
        accepted,
        calls,
        answer(...outcomes: unknown[]) {
            for (const outcome of outcomes) {
                answers.push(Promise.resolve(outcome));
            }
        }
    };
}

async function loadApp() {
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    const ipcMain = {
        handle: (channel: string, handler: (...args: unknown[]) => unknown) =>
            handlers.set(channel, handler)
    };
    const webContents = { send: vi.fn() };
    const window = { isDestroyed: () => false, webContents };
    const win = () => window as never;
    const ipc = await import('@/main/ipc/tracking');
    const auth = await import('@/main/ipc/auth');
    const service = await import('@/main/services/tracking');
    const { getDb } = await import('@/main/services/db');
    const { retryPending } = await import('@/main/services/sync/control-queue');

    ipc.registerTrackingHandlers(ipcMain as never, win);
    auth.registerAuthHandlers(ipcMain as never, win);

    return {
        ipc,
        auth,
        service,
        retryPending,
        win,
        send: webContents.send,
        signIn: async (member: { token: string; userId: string }) => {
            state.signInAs = member;
            await handlers.get('auth:sign-in')!({ sender: webContents });
            await flush();
        },
        rowOf: (clientSessionId: string) =>
            getDb()
                .prepare('SELECT * FROM tracking_sessions WHERE client_session_id = ?')
                .get(clientSessionId) as SessionRow | undefined
    };
}

async function startedSession(app: Awaited<ReturnType<typeof loadApp>>) {
    expect(app.ipc.startTrackedTask(TASK_A, app.win).ok).toBe(true);
    await flush();

    return app.service.getTracking()!.clientSessionId;
}

describe('tracking sync across sign-out and member switches (DTT-360)', () => {
    beforeEach(() => {
        vi.resetModules();
        upsertTrackingSession.mockReset();
        state.stored = { ...MEMBER_1 };
        state.signInAs = null;
        state.idleStart = null;
        stopIdleWatch.mockReset();
        stopTimeReportTimer.mockReset();
        stopActivityReportTimer.mockReset();
        stopCaptureTimer.mockReset();
        mkdirSync(DB_DIR, { recursive: true });
        removeDbFiles();
    });

    afterEach(() => {
        removeDbFiles();
    });

    it('waits for the pause to reach the server when the earlier running upsert is accepted first', async () => {
        const server = fakeServer(ACCEPTED);
        const running = deferred<unknown>();
        const pause = deferred<unknown>();

        server.answer(running.promise, pause.promise);

        const app = await loadApp();
        const id = await startedSession(app);

        app.ipc.pauseTrackedSession(app.win);
        running.settle(ACCEPTED);
        await flush();

        expect(app.rowOf(id)).toMatchObject({ status: 'paused', sync_state: 'pending' });

        const signingOut = app.auth.attemptSignOut(app.win);

        pause.settle(FAILED);

        expect(await signingOut).toEqual({ ok: true });
        expect(server.accepted.get(id)).toEqual({
            status: 'paused',
            periods: app.rowOf(id)!.periods_json
        });

        await app.signIn(MEMBER_2);

        expect(app.ipc.startTrackedTask(TASK_B, app.win).ok).toBe(true);
        await flush();
        expect(server.accepted.get(id)?.status).toBe('paused');
    });

    it('refuses to sign out while the pause in flight cannot reach the server', async () => {
        const server = fakeServer(FAILED);
        const running = deferred<unknown>();
        const pause = deferred<unknown>();

        server.answer(running.promise, pause.promise);

        const app = await loadApp();
        const id = await startedSession(app);

        app.ipc.pauseTrackedSession(app.win);
        running.settle(ACCEPTED);
        await flush();

        const signingOut = app.auth.attemptSignOut(app.win);

        pause.settle(FAILED);

        expect(await signingOut).toEqual({
            ok: false,
            error: { code: 'sync_pending', pendingCount: 1 }
        });
        expect(state.stored).toEqual(MEMBER_1);
        expect(app.rowOf(id)).toMatchObject({ status: 'paused', sync_state: 'failed' });
        expect(server.accepted.get(id)?.status).toBe('running');
    });

    it('keeps a pause answered 401 for its own member while another member works, then sends it', async () => {
        const server = fakeServer(ACCEPTED);
        const running = deferred<unknown>();

        server.answer(running.promise, EXPIRED);

        const app = await loadApp();
        const id = await startedSession(app);

        app.ipc.pauseTrackedSession(app.win);
        running.settle(ACCEPTED);
        await flush();

        expect(state.stored).toBeNull();
        expect(app.rowOf(id)).toMatchObject({
            status: 'paused',
            sync_state: 'pending',
            is_current: 1
        });

        await app.signIn(MEMBER_2);

        expect(app.ipc.startTrackedTask(TASK_B, app.win).ok).toBe(true);
        await flush();
        await app.retryPending();
        await flush();

        expect(app.rowOf(id)).toMatchObject({
            user_id: 'member-1',
            status: 'paused',
            sync_state: 'pending',
            is_current: 0
        });
        expect(server.calls.filter((call) => call.clientSessionId === id)).not.toContainEqual(
            expect.objectContaining({ token: MEMBER_2.token })
        );

        app.ipc.pauseTrackedSession(app.win);
        await flush();

        expect(await app.auth.attemptSignOut(app.win)).toEqual({ ok: true });

        await app.signIn(MEMBER_1);
        await app.retryPending();
        await flush();

        expect(server.calls.at(-1)).toEqual({
            token: MEMBER_1.token,
            clientSessionId: id,
            status: 'paused'
        });
        expect(server.accepted.get(id)?.status).toBe('paused');
        expect(app.rowOf(id)).toBeUndefined();
    });

    it('sends a session cut off by a 401 while running as paused once its member is back', async () => {
        const server = fakeServer(ACCEPTED);

        server.answer(EXPIRED);

        const app = await loadApp();

        expect(app.ipc.startTrackedTask(TASK_A, app.win).ok).toBe(true);

        const id = app.service.getTracking()!.clientSessionId;

        await flush();

        expect(state.stored).toBeNull();
        expect(app.rowOf(id)).toMatchObject({ status: 'paused', sync_state: 'pending' });

        await app.signIn(MEMBER_2);

        expect(app.ipc.startTrackedTask(TASK_B, app.win).ok).toBe(true);
        await flush();
        app.ipc.pauseTrackedSession(app.win);
        await flush();

        expect(await app.auth.attemptSignOut(app.win)).toEqual({ ok: true });

        await app.signIn(MEMBER_1);
        await app.retryPending();
        await flush();

        expect(server.calls.filter((call) => call.clientSessionId === id)).toEqual([
            { token: MEMBER_1.token, clientSessionId: id, status: 'running' },
            { token: MEMBER_1.token, clientSessionId: id, status: 'paused' }
        ]);
        expect(server.accepted.get(id)?.status).toBe('paused');
        expect(app.rowOf(id)).toBeUndefined();
    });

    it("keeps a member's session when another request expired the token and someone else signs in", async () => {
        const server = fakeServer(ACCEPTED);
        const app = await loadApp();
        const id = await startedSession(app);

        state.stored = null;
        await app.signIn(MEMBER_2);
        await app.retryPending();
        await flush();

        expect(server.calls.filter((call) => call.clientSessionId === id)).not.toContainEqual(
            expect.objectContaining({ token: MEMBER_2.token })
        );
        expect(app.service.getTracking()).toBeNull();
        expect(app.rowOf(id)).toMatchObject({ status: 'paused', sync_state: 'pending' });
        expect(await app.auth.attemptSignOut(app.win)).toEqual({ ok: true });

        await app.signIn(MEMBER_1);

        expect(server.calls.at(-1)).toEqual({
            token: MEMBER_1.token,
            clientSessionId: id,
            status: 'paused'
        });
        expect(server.accepted.get(id)?.status).toBe('paused');
    });

    it("stops the previous member's monitoring when another member signs in", async () => {
        fakeServer(ACCEPTED);

        const app = await loadApp();

        await startedSession(app);
        state.stored = null;
        app.send.mockClear();
        await app.signIn(MEMBER_2);

        expect(stopCaptureTimer).toHaveBeenCalledTimes(1);
        expect(stopActivityReportTimer).toHaveBeenCalledTimes(1);
        expect(stopTimeReportTimer).toHaveBeenCalledTimes(1);
        expect(stopIdleWatch).toHaveBeenCalledTimes(1);
        expect(app.send).toHaveBeenCalledWith('tracking:on-state-changed', null);
    });

    it('ends an idle session at the idle start when another member signs in', async () => {
        const server = fakeServer(ACCEPTED);
        const app = await loadApp();
        const id = await startedSession(app);
        const idleStart = app.service.instantNow();

        state.idleStart = idleStart;
        await flush();
        state.stored = null;
        await app.signIn(MEMBER_2);

        expect(JSON.parse(app.rowOf(id)!.periods_json).at(-1).endedAt).toBe(idleStart.iso);

        expect(await app.auth.attemptSignOut(app.win)).toEqual({ ok: true });
        await app.signIn(MEMBER_1);

        expect(JSON.parse(server.accepted.get(id)!.periods).at(-1).endedAt).toBe(idleStart.iso);
    });

    it('ends an idle session at the idle start when its upsert answers 401', async () => {
        const server = fakeServer(ACCEPTED);
        const running = deferred<unknown>();

        server.answer(running.promise);

        const app = await loadApp();
        const id = await startedSession(app);
        const idleStart = app.service.instantNow();

        state.idleStart = idleStart;
        await flush();
        running.settle(EXPIRED);
        await flush();

        expect(state.stored).toBeNull();
        expect(JSON.parse(app.rowOf(id)!.periods_json).at(-1).endedAt).toBe(idleStart.iso);
    });

    it('keeps the pause queued when sign-out goes through with sync blocked for the account', async () => {
        const server = fakeServer(ACCEPTED);
        const app = await loadApp();
        const { pauseAllSync } = await import('@/main/services/sync/account');
        const id = await startedSession(app);

        server.answer(FAILED);
        app.ipc.pauseTrackedSession(app.win);
        await flush();
        pauseAllSync();

        expect(await app.auth.attemptSignOut(app.win)).toEqual({ ok: true });
        expect(app.rowOf(id)).toMatchObject({ status: 'paused', sync_state: 'failed' });

        await app.signIn(MEMBER_2);

        expect(app.ipc.startTrackedTask(TASK_B, app.win).ok).toBe(true);
        await flush();
        app.ipc.pauseTrackedSession(app.win);
        await flush();

        expect(await app.auth.attemptSignOut(app.win)).toEqual({ ok: true });

        await app.signIn(MEMBER_1);
        await app.retryPending();
        await flush();

        expect(server.accepted.get(id)?.status).toBe('paused');
    });

    it('keeps the next member signed in when an older upsert of the previous member answers 401', async () => {
        const server = fakeServer(ACCEPTED);
        const pause = deferred<unknown>();

        server.answer(ACCEPTED, pause.promise);

        const app = await loadApp();
        const id = await startedSession(app);

        app.ipc.pauseTrackedSession(app.win);
        state.stored = null;
        await app.signIn(MEMBER_2);

        expect(app.ipc.startTrackedTask(TASK_B, app.win).ok).toBe(true);
        await flush();

        const next = app.service.getTracking()!.clientSessionId;

        pause.settle(EXPIRED);
        await flush();

        expect(state.stored).toEqual(MEMBER_2);
        expect(app.service.getTracking()).toMatchObject({
            clientSessionId: next,
            status: 'running'
        });
        expect(app.rowOf(id)).toMatchObject({ user_id: 'member-1', sync_state: 'failed' });

        app.ipc.pauseTrackedSession(app.win);
        await flush();

        expect(await app.auth.attemptSignOut(app.win)).toEqual({ ok: true });

        await app.signIn(MEMBER_1);
        await app.retryPending();
        await flush();

        expect(server.calls.at(-1)).toEqual({
            token: MEMBER_1.token,
            clientSessionId: id,
            status: 'paused'
        });
        expect(server.accepted.get(id)?.status).toBe('paused');
    });

    it('sends the queued pause when the same member signs back in after a 401', async () => {
        const server = fakeServer(ACCEPTED);
        const running = deferred<unknown>();

        server.answer(running.promise, EXPIRED);

        const app = await loadApp();
        const id = await startedSession(app);

        app.ipc.pauseTrackedSession(app.win);
        running.settle(ACCEPTED);
        await flush();
        await app.signIn(MEMBER_1);

        expect(server.calls.at(-1)).toEqual({
            token: MEMBER_1.token,
            clientSessionId: id,
            status: 'paused'
        });
        expect(server.accepted.get(id)?.status).toBe('paused');
        expect(app.service.isSessionSynced(id)).toBe(true);
    });

    it('signs out at once when every upsert of the session was accepted', async () => {
        const server = fakeServer(ACCEPTED);
        const app = await loadApp();
        const id = await startedSession(app);

        app.ipc.pauseTrackedSession(app.win);
        await flush();

        expect(await app.auth.attemptSignOut(app.win)).toEqual({ ok: true });
        expect(server.calls.map((call) => call.status)).toEqual(['running', 'paused']);
        expect(server.accepted.get(id)?.status).toBe('paused');
    });

    it('marks a session restored after a relaunch synced once its upsert is accepted', async () => {
        const server = fakeServer(ACCEPTED);
        let app = await loadApp();
        const id = await startedSession(app);

        app.service.checkpointNow();
        vi.resetModules();
        app = await loadApp();
        app.service.restoreTracking(MEMBER_1.userId);
        app.ipc.syncRestoredTracking(app.win);
        await flush();

        expect(server.accepted.get(id)?.status).toBe('paused');
        expect(app.service.isSessionSynced(id)).toBe(true);
        expect(app.service.listPendingSessions('member-1')).toEqual([]);
    });
});
