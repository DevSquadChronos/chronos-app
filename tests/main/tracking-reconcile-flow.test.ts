import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DB_DIR = '/tmp/chronos-app-test-reconcile-flow';
const DB_PATH = join(DB_DIR, 'chronos.sqlite3');

const upserts: { periods: { startedAt: string; endedAt: string | null }[] }[] = [];
const readTimeEntries = vi.fn();
const entryIds = new Map<string, number>();

function entryIdFor(startedAt: string): number {
    if (!entryIds.has(startedAt)) {
        entryIds.set(startedAt, 100 + entryIds.size);
    }

    return entryIds.get(startedAt) as number;
}

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(DB_DIR) },
    shell: { openExternal: vi.fn() }
}));

vi.mock('@/main/services/storage', () => ({
    readSession: () => ({ token: 'token-123', userId: 'member-1' }),
    clearSession: vi.fn(),
    writeSession: vi.fn()
}));

vi.mock('@/main/services/tracking/api', () => ({
    upsertTrackingSession: async (
        _token: string,
        tracking: { periods: { startedAt: string; endedAt: string | null }[] }
    ) => {
        upserts.push({ periods: tracking.periods.map((period) => ({ ...period })) });

        return { ok: true, value: undefined };
    }
}));

vi.mock('@/main/services/time-entries', () => ({
    readTimeEntries: (...args: unknown[]) => readTimeEntries(...args)
}));

vi.mock('@/main/services/live-updates', () => ({ stopLiveConnection: vi.fn() }));
vi.mock('@/main/services/idle', () => ({
    startIdleWatch: vi.fn(),
    stopIdleWatch: vi.fn(),
    takePendingIdleInstant: vi.fn(() => null)
}));
vi.mock('@/main/services/screenshot', () => ({
    startCaptureTimer: vi.fn(),
    stopCaptureTimer: vi.fn()
}));
vi.mock('@/main/services/activity-report', () => ({
    startActivityReportTimer: vi.fn(),
    stopActivityReportTimer: vi.fn(),
    reportNowFor: vi.fn()
}));
vi.mock('@/main/services/time-report', () => ({
    startTimeReportTimer: vi.fn(),
    stopTimeReportTimer: vi.fn(),
    reportNowFor: vi.fn()
}));
vi.mock('@/main/services/recent-tracked-tasks', () => ({ recordTaskTracked: vi.fn() }));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

function removeDbFiles() {
    for (const suffix of ['', '-wal', '-shm']) {
        rmSync(`${DB_PATH}${suffix}`, { force: true });
    }
}

function entry(period: { startedAt: string; endedAt: string | null }, trackedSeconds?: number) {
    const seconds = Math.round(
        (Date.parse(period.endedAt as string) - Date.parse(period.startedAt)) / 1000
    );

    return {
        id: entryIdFor(period.startedAt),
        startedAt: period.startedAt,
        endedAt: null,
        trackedSeconds: trackedSeconds ?? seconds,
        project: { id: 2, name: 'Mobile App' },
        task: { id: 501, title: 'Offline sync' }
    };
}

describe('deleting time from the tracked session end to end (DTT-164)', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 8, 4, 12, 0, 0));
        mkdirSync(DB_DIR, { recursive: true });
        removeDbFiles();
        upserts.length = 0;
        entryIds.clear();
        readTimeEntries.mockReset();
        readTimeEntries.mockResolvedValue({ ok: true, value: [] });
    });

    afterEach(() => {
        vi.useRealTimers();
        removeDbFiles();
    });

    async function trackThreePeriods({ learn = true } = {}) {
        const win = { isDestroyed: () => false, webContents: { send: vi.fn() } };
        const ipc = await import('@/main/ipc/tracking');
        const handlers: Record<string, Handler> = {};

        ipc.registerTrackingHandlers(
            {
                handle: (channel: string, handler: Handler) => (handlers[channel] = handler)
            } as never,
            () => win as never
        );

        await handlers['tracking:start'](
            {},
            {
                organizationSlug: 'atlas-labs',
                taskId: 501,
                taskTitle: 'Offline sync',
                projectName: 'Mobile App'
            }
        );
        await vi.advanceTimersByTimeAsync(60_000);
        await handlers['tracking:pause']({});
        await vi.advanceTimersByTimeAsync(10_000);
        await handlers['tracking:resume']({});
        await vi.advanceTimersByTimeAsync(30_000);
        await handlers['tracking:pause']({});
        await vi.advanceTimersByTimeAsync(5_000);
        await handlers['tracking:resume']({});
        await vi.advanceTimersByTimeAsync(20_000);
        await handlers['tracking:pause']({});

        if (learn) {
            const tracking = await import('@/main/services/tracking');
            const periods = tracking.getTracking()!.periods;

            readTimeEntries.mockResolvedValue({
                ok: true,
                value: periods.map((period) => entry(period))
            });
            await vi.advanceTimersByTimeAsync(30_000);
            readTimeEntries.mockClear();
        }

        return { ipc, handlers, win };
    }

    it('drops the deleted period, shrinks the session and never sends it again', async () => {
        const { ipc, handlers, win } = await trackThreePeriods();
        const tracking = await import('@/main/services/tracking');
        const session = tracking.getTracking();
        const [first, second, third] = session!.periods;

        expect(tracking.getAcceptedClosedPeriods()?.periods).toHaveLength(3);
        expect(session!.durationMs).toBe(110_000);

        readTimeEntries.mockResolvedValue({
            ok: true,
            value: [entry(first), entry(third)]
        });

        await ipc.reconcileTrackedPeriods(() => win as never, 'atlas-labs');

        expect(tracking.getTracking()?.periods.map((p) => p.startedAt)).toEqual([
            first.startedAt,
            third.startedAt
        ]);
        expect(tracking.getTracking()?.durationMs).toBe(80_000);
        expect(win.webContents.send).toHaveBeenLastCalledWith(
            'tracking:on-state-changed',
            expect.objectContaining({ durationMs: 80_000 })
        );

        upserts.length = 0;
        await vi.advanceTimersByTimeAsync(5_000);
        await handlers['tracking:resume']({});
        await vi.advanceTimersByTimeAsync(0);

        expect(upserts).toHaveLength(1);
        expect(upserts[0].periods.map((p) => p.startedAt)).not.toContain(second.startedAt);
        expect(upserts[0].periods).toHaveLength(3);
    });

    it('keeps the running period when its own entry is missing', async () => {
        const { ipc, handlers, win } = await trackThreePeriods();
        await vi.advanceTimersByTimeAsync(5_000);
        await handlers['tracking:resume']({});
        await vi.advanceTimersByTimeAsync(30_000);
        readTimeEntries.mockResolvedValue({ ok: true, value: [] });

        await ipc.reconcileTrackedPeriods(() => win as never, null);

        const tracking = await import('@/main/services/tracking');
        const periods = tracking.getTracking()?.periods ?? [];

        expect(periods).toHaveLength(1);
        expect(periods[0].endedAt).toBeNull();
        expect(tracking.getTracking()?.status).toBe('running');
    });

    it('returns to idle when every accepted period was deleted from a paused session', async () => {
        const { ipc, win } = await trackThreePeriods();
        readTimeEntries.mockResolvedValue({ ok: true, value: [] });

        await ipc.reconcileTrackedPeriods(() => win as never, 'atlas-labs');

        const tracking = await import('@/main/services/tracking');

        expect(tracking.getTracking()).toBeNull();
        expect(win.webContents.send).toHaveBeenLastCalledWith('tracking:on-state-changed', null);
    });

    it('removes nothing from a restored session until it has synced once', async () => {
        const first = await trackThreePeriods();
        const tracking = await import('@/main/services/tracking');
        tracking.abandonTracking();

        vi.resetModules();
        const restored = await import('@/main/services/tracking');
        restored.restoreTracking('member-1');
        const ipc = await import('@/main/ipc/tracking');
        readTimeEntries.mockResolvedValue({ ok: true, value: [] });

        await ipc.reconcileTrackedPeriods(() => first.win as never, 'atlas-labs');

        expect(readTimeEntries).not.toHaveBeenCalled();
        expect(restored.getTracking()?.periods).toHaveLength(3);
    });

    it('removes nothing for periods the backend has not recorded yet', async () => {
        const { ipc, win } = await trackThreePeriods({ learn: false });
        readTimeEntries.mockResolvedValue({ ok: true, value: [] });

        await ipc.reconcileTrackedPeriods(() => win as never, 'atlas-labs');

        const tracking = await import('@/main/services/tracking');

        expect(tracking.getAcceptedClosedPeriods()?.periods ?? []).toHaveLength(0);
        expect(tracking.getTracking()?.periods).toHaveLength(3);
    });

    it('learns the entries on its own 30 seconds after the last accepted upsert', async () => {
        const { ipc, win } = await trackThreePeriods();
        const tracking = await import('@/main/services/tracking');

        expect(tracking.getAcceptedClosedPeriods()?.periods).toHaveLength(3);

        readTimeEntries.mockResolvedValue({ ok: true, value: [] });
        await ipc.reconcileTrackedPeriods(() => win as never, 'atlas-labs');

        expect(tracking.getTracking()).toBeNull();
    });

    it('does not read the entries while the backend may still be recording the last upsert', async () => {
        const { ipc, handlers, win } = await trackThreePeriods();

        await handlers['tracking:resume']({});
        await handlers['tracking:pause']({});
        readTimeEntries.mockClear();
        readTimeEntries.mockResolvedValue({ ok: true, value: [] });

        await ipc.reconcileTrackedPeriods(() => win as never, 'atlas-labs');

        expect(readTimeEntries).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(30_000);

        expect(readTimeEntries).toHaveBeenCalledTimes(1);
    });

    it('keeps a period whose entry still exists even when its start was edited', async () => {
        const { ipc, win } = await trackThreePeriods();
        const tracking = await import('@/main/services/tracking');
        const [first, second, third] = tracking.getTracking()!.periods;

        readTimeEntries.mockResolvedValue({
            ok: true,
            value: [
                entry(first),
                { ...entry(second), startedAt: '2026-09-04T09:00:00.000Z' },
                entry(third)
            ]
        });

        await ipc.reconcileTrackedPeriods(() => win as never, 'atlas-labs');

        expect(tracking.getTracking()?.periods).toHaveLength(3);
    });

    it('shows the backend seconds after a screenshot was deleted, without touching the periods sent', async () => {
        const { ipc, handlers, win } = await trackThreePeriods();
        const tracking = await import('@/main/services/tracking');
        const [first, second, third] = tracking.getTracking()!.periods;

        readTimeEntries.mockResolvedValue({
            ok: true,
            value: [entry(first, 30), entry(second), entry(third)]
        });

        await ipc.reconcileTrackedPeriods(() => win as never, 'atlas-labs');

        expect(tracking.getSnapshot()?.durationMs).toBe(80_000);
        expect(tracking.getTracking()?.durationMs).toBe(110_000);
        expect(win.webContents.send).toHaveBeenLastCalledWith(
            'tracking:on-state-changed',
            expect.objectContaining({ durationMs: 80_000 })
        );

        upserts.length = 0;
        await vi.advanceTimersByTimeAsync(5_000);
        await handlers['tracking:resume']({});
        await vi.advanceTimersByTimeAsync(0);

        expect(upserts[0].periods).toEqual([
            { startedAt: first.startedAt, endedAt: first.endedAt },
            { startedAt: second.startedAt, endedAt: second.endedAt },
            { startedAt: third.startedAt, endedAt: third.endedAt },
            expect.objectContaining({ endedAt: null })
        ]);
    });

    it('goes back to the full duration once the backend counts the whole period again', async () => {
        const { ipc, win } = await trackThreePeriods();
        const tracking = await import('@/main/services/tracking');
        const [first, second, third] = tracking.getTracking()!.periods;

        readTimeEntries.mockResolvedValue({
            ok: true,
            value: [entry(first, 30), entry(second), entry(third)]
        });
        await ipc.reconcileTrackedPeriods(() => win as never, 'atlas-labs');

        readTimeEntries.mockResolvedValue({
            ok: true,
            value: [entry(first), entry(second), entry(third)]
        });
        await ipc.reconcileTrackedPeriods(() => win as never, 'atlas-labs');

        expect(tracking.getSnapshot()?.durationMs).toBe(110_000);
    });
});
