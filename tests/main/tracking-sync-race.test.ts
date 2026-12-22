import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DB_DIR = '/tmp/chronos-app-test-tracking-sync-race';
const DB_PATH = join(DB_DIR, 'chronos.sqlite3');

const upsertTrackingSession = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(DB_DIR) }
}));

vi.mock('@/main/services/storage', () => ({
    readSession: () => ({ token: 'token-123', userId: 'member-1' }),
    clearSession: vi.fn(),
    writeSession: vi.fn()
}));

vi.mock('@/main/services/tracking/api', () => ({
    upsertTrackingSession: (...args: unknown[]) => upsertTrackingSession(...args)
}));

vi.mock('@/main/services/idle', () => ({
    startIdleWatch: vi.fn(),
    stopIdleWatch: vi.fn(),
    takePendingIdleInstant: vi.fn().mockReturnValue(null)
}));

vi.mock('@/main/services/screenshot', () => ({
    startCaptureTimer: vi.fn(),
    stopCaptureTimer: vi.fn(),
    discardSessionEntries: vi.fn()
}));

vi.mock('@/main/services/activity-report', () => ({
    startActivityReportTimer: vi.fn(),
    stopActivityReportTimer: vi.fn(),
    reportNowFor: vi.fn(),
    discardSessionEntries: vi.fn()
}));

vi.mock('@/main/services/time-report', () => ({
    startTimeReportTimer: vi.fn(),
    stopTimeReportTimer: vi.fn(),
    reportNowFor: vi.fn(),
    discardSessionEntries: vi.fn()
}));

vi.mock('@/main/services/recent-tracked-tasks', () => ({
    recordTaskTracked: vi.fn()
}));

vi.mock('@/main/services/time-entries', () => ({
    readTimeEntries: vi.fn()
}));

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

const START = {
    organizationSlug: 'atlas-labs',
    taskId: 501,
    taskTitle: 'Offline sync',
    projectName: 'Mobile App'
};

const SWITCH_TO = {
    organizationSlug: 'atlas-labs',
    taskId: 502,
    taskTitle: 'Release notes',
    projectName: 'Mobile App'
};

async function loadTracking() {
    const ipc = await import('@/main/ipc/tracking');
    const service = await import('@/main/services/tracking');
    const { retryPending } = await import('@/main/services/sync/control-queue');
    const win = () => null;

    ipc.registerTrackingHandlers({ handle: vi.fn() } as never, win);

    return { ipc, service, retryPending, win };
}

describe('tracking sync while an earlier upsert of the session is in flight (DTT-356)', () => {
    beforeEach(() => {
        vi.resetModules();
        upsertTrackingSession.mockReset();
        mkdirSync(DB_DIR, { recursive: true });
        removeDbFiles();
    });

    afterEach(() => {
        removeDbFiles();
    });

    it('keeps a stop queued when only the earlier running upsert was accepted, and retries it', async () => {
        const running = deferred<unknown>();

        upsertTrackingSession
            .mockReturnValueOnce(running.promise)
            .mockResolvedValueOnce(FAILED)
            .mockResolvedValueOnce(ACCEPTED);

        const { ipc, service, retryPending, win } = await loadTracking();

        expect(ipc.startTrackedTask(START, win).ok).toBe(true);
        await flush();
        expect(upsertTrackingSession).toHaveBeenCalledTimes(1);

        expect(ipc.stopTrackedSession(win).ok).toBe(true);

        running.settle(ACCEPTED);
        await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(2));
        await flush();

        const pending = service.listPendingSessions('member-1');

        expect(pending).toHaveLength(1);
        expect(pending[0].status).toBe('paused');
        expect(pending[0].periods.at(-1)?.endedAt).not.toBeNull();

        await retryPending();
        await flush();

        expect(upsertTrackingSession).toHaveBeenCalledTimes(3);
        expect(upsertTrackingSession.mock.calls[2][1]).toMatchObject({
            clientSessionId: pending[0].clientSessionId,
            status: 'paused'
        });
        expect(service.listPendingSessions('member-1')).toHaveLength(0);
    });

    it('keeps the closed session of a switch queued when only its earlier running upsert was accepted', async () => {
        const running = deferred<unknown>();

        upsertTrackingSession
            .mockReturnValueOnce(running.promise)
            .mockResolvedValueOnce(FAILED)
            .mockResolvedValue(ACCEPTED);

        const { ipc, service, win } = await loadTracking();

        expect(ipc.startTrackedTask(START, win).ok).toBe(true);
        await flush();

        const closedId = service.getTracking()?.clientSessionId;

        expect(ipc.switchTrackedTask(SWITCH_TO, win).ok).toBe(true);

        running.settle(ACCEPTED);
        await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(3));
        await flush();

        const closed = service
            .listPendingSessions('member-1')
            .find((s) => s.clientSessionId === closedId);

        expect(closed).toBeDefined();
        expect(closed?.status).toBe('paused');
        expect(closed?.periods.at(-1)?.endedAt).not.toBeNull();
    });

    it('still removes a stopped session once its own stop upsert is accepted', async () => {
        upsertTrackingSession.mockResolvedValue(ACCEPTED);

        const { ipc, service, win } = await loadTracking();

        expect(ipc.startTrackedTask(START, win).ok).toBe(true);
        await flush();
        expect(ipc.stopTrackedSession(win).ok).toBe(true);
        await flush();

        expect(upsertTrackingSession).toHaveBeenCalledTimes(2);
        expect(service.listPendingSessions('member-1')).toHaveLength(0);
    });

    it('still removes a stopped session when its stop is accepted right after the running upsert', async () => {
        const running = deferred<unknown>();

        upsertTrackingSession.mockReturnValueOnce(running.promise).mockResolvedValue(ACCEPTED);

        const { ipc, service, win } = await loadTracking();

        expect(ipc.startTrackedTask(START, win).ok).toBe(true);
        await flush();
        expect(ipc.stopTrackedSession(win).ok).toBe(true);

        running.settle(ACCEPTED);
        await vi.waitFor(() => expect(upsertTrackingSession).toHaveBeenCalledTimes(2));
        await flush();

        expect(service.listPendingSessions('member-1')).toHaveLength(0);
    });
});
