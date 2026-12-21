import { mkdirSync, rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceTask } from '@/contracts/organizations';
import type { Timebox } from '@/contracts/timebox';
import type { TrackingSnapshot } from '@/contracts/tracking';

const DIR = '/tmp/chronos-app-test-timebox-monitor';
const MINUTE = 60_000;
const START = new Date(2026, 9, 27, 10, 0, 0).getTime();

vi.mock('electron', () => ({ app: { getPath: () => DIR } }));

let snapshot: TrackingSnapshot | null = null;
let seeded = true;

vi.mock('@/main/services/tracking', () => ({ getSnapshot: () => snapshot }));
vi.mock('@/main/services/tracking/daily-elapsed', () => ({
    hasDailyBase: () => seeded
}));

const notify = vi.fn();
const emitAlert = vi.fn();
const pause = vi.fn();
const report = vi.fn();

function timebox(overrides: Partial<Timebox> = {}): Timebox {
    return {
        taskId: 42,
        limitSeconds: 90 * 60,
        counts: 'today',
        onLimit: 'notify',
        warnBeforeLimit: true,
        warningSent: false,
        limitSent: false,
        ...overrides
    };
}

function task(box: Timebox | null, overrides: Partial<WorkspaceTask> = {}): WorkspaceTask {
    return {
        id: 42,
        title: 'Design system audit',
        project: { id: 1, name: 'Website' },
        trackedSecondsToday: 79 * 60,
        trackedSecondsAllTime: 79 * 60,
        lastTrackedAt: null,
        requestedBy: null,
        pinnedToday: true,
        timebox: box,
        ...overrides
    };
}

function running(dailyBaselineMs = 79 * MINUTE, taskId = 42): TrackingSnapshot {
    return {
        sessionId: 'session-1',
        organizationSlug: 'atlas',
        task: { id: taskId, title: 'Design system audit', projectName: 'Website' },
        status: 'running',
        startedAt: new Date(START).toISOString(),
        durationMs: 0,
        runningSince: Date.now(),
        syncState: 'synced',
        dailyBaselineMs
    } as TrackingSnapshot;
}

async function load(box: Timebox | null, taskOverrides: Partial<WorkspaceTask> = {}) {
    const cache = await import('@/main/services/timebox/cache');
    const monitor = await import('@/main/services/timebox/monitor');
    const store = await import('@/main/services/timebox/shown-store');

    cache.replaceTimeboxes('atlas', [task(box, taskOverrides)], '2026-10-27');
    monitor.configureTimeboxMonitor({ notify, emitAlert, pause, report });

    return { cache, monitor, store };
}

function kinds(): string[] {
    return notify.mock.calls.map(([alert]) => alert.kind);
}

describe('timebox monitor', () => {
    beforeEach(() => {
        rmSync(DIR, { recursive: true, force: true });
        mkdirSync(DIR, { recursive: true });
        vi.resetModules();
        vi.useFakeTimers();
        vi.setSystemTime(START);
        snapshot = null;
        seeded = true;

        for (const mock of [notify, emitAlert, pause, report]) {
            mock.mockReset();
        }

        report.mockResolvedValue('reported');
        pause.mockReturnValue(true);
        vi.spyOn(console, 'info').mockImplementation(() => {});
    });

    afterEach(async () => {
        (await import('@/main/services/timebox/monitor')).stopTimeboxMonitor();
        vi.useRealTimers();
        rmSync(DIR, { recursive: true, force: true });
    });

    it('notifies 10 minutes before and at the limit, once each', async () => {
        const { monitor } = await load(timebox());
        snapshot = running();

        monitor.reevaluate();
        await vi.advanceTimersByTimeAsync(MINUTE - 1);
        expect(notify).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);
        expect(kinds()).toEqual(['warning']);

        await vi.advanceTimersByTimeAsync(10 * MINUTE);
        expect(kinds()).toEqual(['warning', 'limit']);

        await vi.advanceTimersByTimeAsync(60 * MINUTE);
        monitor.reevaluate();
        expect(kinds()).toEqual(['warning', 'limit']);
    });

    it('sends the alert to the window with the task and limit', async () => {
        const { monitor } = await load(timebox());
        snapshot = running(80 * MINUTE);

        monitor.reevaluate();

        expect(emitAlert).toHaveBeenCalledWith({
            organizationSlug: 'atlas',
            taskId: 42,
            taskTitle: 'Design system audit',
            kind: 'warning',
            limitSeconds: 5400,
            paused: false
        });
    });

    it('skips the warning when it is off', async () => {
        const { monitor } = await load(timebox({ warnBeforeLimit: false }));
        snapshot = running();

        monitor.reevaluate();
        await vi.advanceTimersByTimeAsync(11 * MINUTE);

        expect(kinds()).toEqual(['limit']);
    });

    it('pauses before notifying when the timebox says so', async () => {
        const { monitor } = await load(timebox({ onLimit: 'notify_and_pause' }));
        snapshot = running(90 * MINUTE);
        pause.mockImplementation(() => {
            expect(notify).not.toHaveBeenCalled();

            return true;
        });

        monitor.reevaluate();

        expect(pause).toHaveBeenCalledTimes(1);
        expect(notify.mock.calls[0][0]).toMatchObject({ kind: 'limit', paused: true });
    });

    it('keeps the timer running for Notify me', async () => {
        const { monitor } = await load(timebox());
        snapshot = running(95 * MINUTE);

        monitor.reevaluate();

        expect(pause).not.toHaveBeenCalled();
        expect(notify.mock.calls[0][0]).toMatchObject({ kind: 'limit', paused: false });
    });

    it('shows only the limit when both moments already passed', async () => {
        const { monitor, store } = await load(timebox());
        snapshot = running(190 * MINUTE);

        monitor.reevaluate();

        expect(kinds()).toEqual(['limit']);
        expect(
            store.hasShown({
                organizationSlug: 'atlas',
                taskId: 42,
                kind: 'warning',
                period: '2026-10-27',
                fingerprint: '5400|today|notify|true'
            })
        ).toBe(true);
        expect(report).toHaveBeenCalledTimes(1);
        expect(report).toHaveBeenCalledWith('atlas', 42, 'limit');
    });

    it('arms nothing for a paused session or another task', async () => {
        const { monitor } = await load(timebox());

        snapshot = { ...running(100 * MINUTE), status: 'paused', runningSince: null };
        monitor.reevaluate();
        snapshot = running(100 * MINUTE, 7);
        monitor.reevaluate();
        await vi.advanceTimersByTimeAsync(120 * MINUTE);

        expect(notify).not.toHaveBeenCalled();
    });

    it('respects moments the server already recorded today', async () => {
        const { monitor } = await load(timebox({ warningSent: true, limitSent: true }));
        snapshot = running(100 * MINUTE);

        monitor.reevaluate();

        expect(notify).not.toHaveBeenCalled();
    });

    it('ignores yesterday sent flags for a Today timebox', async () => {
        const { cache, monitor } = await load(null);
        cache.replaceTimeboxes(
            'atlas',
            [task(timebox({ warningSent: true, limitSent: true }))],
            '2026-10-26'
        );
        snapshot = running(100 * MINUTE);

        monitor.reevaluate();

        expect(kinds()).toEqual(['limit']);
    });

    it('does not repeat after a restart', async () => {
        const first = await load(timebox());
        snapshot = running(100 * MINUTE);
        first.monitor.reevaluate();
        first.monitor.stopTimeboxMonitor();

        vi.resetModules();
        const second = await load(timebox());
        second.monitor.reevaluate();

        expect(kinds()).toEqual(['limit']);
    });

    it('re-arms against zero when the day changes', async () => {
        const { monitor } = await load(timebox({ limitSeconds: 15 * 60 }));
        vi.setSystemTime(new Date(2026, 9, 27, 23, 50, 0));
        snapshot = running(20 * MINUTE);
        monitor.reevaluate();
        expect(kinds()).toEqual(['limit']);

        vi.setSystemTime(new Date(2026, 9, 28, 0, 0, 5));
        snapshot = running(0);
        monitor.reevaluate();
        await vi.advanceTimersByTimeAsync(5 * MINUTE);
        expect(kinds()).toEqual(['limit', 'warning']);

        await vi.advanceTimersByTimeAsync(10 * MINUTE);
        expect(kinds()).toEqual(['limit', 'warning', 'limit']);
    });

    it('counts time before today for an All time timebox', async () => {
        const { monitor } = await load(timebox({ counts: 'all_time', limitSeconds: 110 * 60 }), {
            trackedSecondsToday: 10 * 60,
            trackedSecondsAllTime: 100 * 60
        });
        snapshot = running(10 * MINUTE);

        monitor.reevaluate();
        expect(kinds()).toEqual(['warning']);

        await vi.advanceTimersByTimeAsync(10 * MINUTE);
        expect(kinds()).toEqual(['warning', 'limit']);
    });

    it('falls back to the cached total when the daily base is not seeded', async () => {
        seeded = false;
        const { monitor } = await load(timebox(), { trackedSecondsToday: 85 * 60 });
        snapshot = running(0);

        monitor.reevaluate();

        expect(kinds()).toEqual(['warning']);
    });

    it('fires an overdue moment as soon as it is re-evaluated after sleep', async () => {
        const { monitor } = await load(timebox({ warnBeforeLimit: false }));
        snapshot = running();
        monitor.reevaluate();

        vi.setSystemTime(START + 30 * MINUTE);
        monitor.reevaluate();

        expect(kinds()).toEqual(['limit']);
    });

    it('re-arms after an edit clears the shown moments', async () => {
        const { cache, monitor, store } = await load(timebox({ limitSeconds: 60 * 60 }));
        snapshot = running(100 * MINUTE);
        monitor.reevaluate();
        expect(kinds()).toEqual(['limit']);

        store.clearForTask('atlas', 42);
        monitor.forgetFiredForTask('atlas', 42);
        cache.patchCachedTimebox('atlas', 42, timebox({ limitSeconds: 120 * 60 }));
        monitor.reevaluate();
        await vi.advanceTimersByTimeAsync(10 * MINUTE);
        expect(kinds()).toEqual(['limit', 'warning']);

        await vi.advanceTimersByTimeAsync(10 * MINUTE);
        expect(kinds()).toEqual(['limit', 'warning', 'limit']);
    });

    it('cancels an armed moment when the timebox is removed', async () => {
        const { cache, monitor } = await load(timebox());
        snapshot = running();
        monitor.reevaluate();

        cache.patchCachedTimebox('atlas', 42, null);
        monitor.reevaluate();
        await vi.advanceTimersByTimeAsync(60 * MINUTE);

        expect(notify).not.toHaveBeenCalled();
    });

    it('cancels everything when stopped', async () => {
        const { monitor } = await load(timebox());
        snapshot = running();
        monitor.reevaluate();

        monitor.stopTimeboxMonitor();
        await vi.advanceTimersByTimeAsync(60 * MINUTE);

        expect(notify).not.toHaveBeenCalled();
    });

    it('marks a reported moment and retries one that failed', async () => {
        report.mockResolvedValueOnce('retry');
        const { monitor, store } = await load(timebox());
        snapshot = running(100 * MINUTE);

        monitor.reevaluate();
        await vi.advanceTimersByTimeAsync(0);
        expect(store.listUnreported()).toHaveLength(1);

        report.mockResolvedValueOnce('gone');
        await monitor.retryReports();

        expect(report).toHaveBeenCalledTimes(2);
        expect(store.listUnreported()).toHaveLength(0);
    });

    it('keeps a moment unreported when the session expired', async () => {
        report.mockResolvedValue('session_expired');
        const { monitor, store } = await load(timebox());
        snapshot = running(100 * MINUTE);

        monitor.reevaluate();
        await vi.advanceTimersByTimeAsync(0);

        expect(store.listUnreported()).toHaveLength(1);
    });

    it('re-arms by itself after midnight for a Today timebox already notified', async () => {
        const { monitor } = await load(timebox({ limitSeconds: 15 * 60 }));
        vi.setSystemTime(new Date(2026, 9, 27, 23, 50, 0));
        snapshot = running(20 * MINUTE);
        monitor.reevaluate();
        expect(kinds()).toEqual(['limit']);

        snapshot = { ...running(0), durationMs: 0, runningSince: Date.now() + 10 * MINUTE };
        await vi.advanceTimersByTimeAsync(10 * MINUTE + 5_000);
        await vi.advanceTimersByTimeAsync(5 * MINUTE);

        expect(kinds()).toEqual(['limit', 'warning']);
    });

    it('never repeats a moment even when the store cannot be written', async () => {
        const { monitor } = await load(timebox());
        rmSync(DIR, { recursive: true, force: true });
        vi.spyOn(console, 'error').mockImplementation(() => {});
        snapshot = running(100 * MINUTE);

        monitor.reevaluate();
        monitor.reevaluate();

        expect(kinds()).toEqual(['limit']);
    });

    it('keeps a shown warning pending when the limit fires before it is reported', async () => {
        report.mockResolvedValue('retry');
        const { monitor } = await load(timebox());
        snapshot = running();
        monitor.reevaluate();

        await vi.advanceTimersByTimeAsync(11 * MINUTE);
        expect(kinds()).toEqual(['warning', 'limit']);

        report.mockReset();
        report.mockResolvedValue('reported');
        await monitor.retryReports();

        expect(report.mock.calls.map(([, , kind]) => kind)).toEqual(['warning', 'limit']);
    });

    it('caps the armed delay for an All time timebox beyond the timer range', async () => {
        const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
        const { monitor } = await load(timebox({ counts: 'all_time', limitSeconds: 1000 * 3600 }), {
            trackedSecondsToday: 0,
            trackedSecondsAllTime: 0
        });
        snapshot = running(0);

        monitor.reevaluate();

        const delays = setTimeoutSpy.mock.calls.map(([, delay]) => delay);
        expect(delays).toEqual([2_147_483_647]);
    });
});
