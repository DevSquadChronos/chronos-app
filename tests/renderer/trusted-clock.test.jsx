import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useDayKey from '@/renderer/hooks/use-day-key';
import useTracking from '@/renderer/hooks/use-tracking';
import useTrayElapsed from '@/renderer/hooks/use-tray-elapsed';
import {
    isTrustedClockSynced,
    onTrustedClockSynced,
    resetTrustedClock,
    startTrustedClock,
    syncTrustedClock,
    TrustedDate
} from '@/renderer/lib/trusted-clock';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const TRUSTED_MS = new Date(2026, 10, 13, 22, 0, 0).getTime();
const OS_MS = TRUSTED_MS - 2 * HOUR;

let mono = 0;
let pushed = null;
let getNow;

function advance(ms) {
    mono += ms;
    vi.advanceTimersByTime(ms);
}

function installApi(extra = {}) {
    getNow = vi.fn(() => Promise.resolve({ nowMs: TRUSTED_MS + mono, verified: true }));
    window.api = {
        clock: {
            getNow: (...args) => getNow(...args),
            onChanged: vi.fn((callback) => {
                pushed = callback;

                return () => {
                    pushed = null;
                };
            })
        },
        ...extra
    };
}

async function flush() {
    await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
    });
}

beforeEach(() => {
    resetTrustedClock();
    mono = 0;
    pushed = null;
    vi.spyOn(performance, 'now').mockImplementation(() => mono);
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(OS_MS);
    installApi();
});

afterEach(() => {
    cleanup();
    resetTrustedClock();
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete window.api;
});

describe('trusted clock', () => {
    it('falls back to the OS clock before the first sync', () => {
        expect(isTrustedClockSynced()).toBe(false);
        expect(new TrustedDate().now()).toBe(OS_MS);
        expect(new TrustedDate().getTime()).toBe(OS_MS);
    });

    it.each([
        ['+1 hour', HOUR],
        ['-1 hour', -HOUR],
        ['+1 day', DAY]
    ])('ignores a %s OS clock change after a sync', async (_label, shift) => {
        await act(() => syncTrustedClock());

        expect(new TrustedDate().now()).toBe(TRUSTED_MS);

        vi.setSystemTime(OS_MS + shift);
        mono += 1_500;

        expect(new TrustedDate().now()).toBe(TRUSTED_MS + 1_500);
        expect(new TrustedDate().getTime()).toBe(TRUSTED_MS + 1_500);
    });

    it('keeps the OS clock fallback when getNow rejects', async () => {
        getNow.mockRejectedValueOnce(new Error('unauthorized'));

        await expect(syncTrustedClock()).resolves.toBe(false);
        expect(isTrustedClockSynced()).toBe(false);
        expect(new TrustedDate().now()).toBe(OS_MS);
    });

    it('keeps the OS clock fallback without the clock bridge', async () => {
        window.api = {};

        await expect(syncTrustedClock()).resolves.toBe(false);
        expect(new TrustedDate().now()).toBe(OS_MS);
        expect(() => startTrustedClock()()).not.toThrow();
    });

    it('notifies sync listeners until they unsubscribe', async () => {
        const listener = vi.fn();
        const unsubscribe = onTrustedClockSynced(listener);

        await act(() => syncTrustedClock());
        unsubscribe();
        await act(() => syncTrustedClock());

        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('syncs on start, every minute, on focus, on visibility and on the clock push', async () => {
        const stop = startTrustedClock();
        await flush();

        expect(getNow).toHaveBeenCalledTimes(1);
        expect(new TrustedDate().now()).toBe(TRUSTED_MS);

        advance(60_000);
        await flush();
        expect(getNow).toHaveBeenCalledTimes(2);

        window.dispatchEvent(new Event('focus'));
        await flush();
        expect(getNow).toHaveBeenCalledTimes(3);

        document.dispatchEvent(new Event('visibilitychange'));
        await flush();
        expect(getNow).toHaveBeenCalledTimes(4);

        getNow.mockResolvedValueOnce({ nowMs: TRUSTED_MS + mono + 10 * 60_000, verified: true });
        pushed();
        await flush();
        expect(getNow).toHaveBeenCalledTimes(5);
        expect(new TrustedDate().now()).toBe(TRUSTED_MS + mono + 10 * 60_000);

        stop();
        expect(pushed).toBeNull();

        advance(120_000);
        window.dispatchEvent(new Event('focus'));
        await flush();
        expect(getNow).toHaveBeenCalledTimes(5);
        expect(vi.getTimerCount()).toBe(0);
    });
});

describe('useDayKey with trusted time', () => {
    it('keeps the real day when the OS clock moves to another day', async () => {
        await act(() => syncTrustedClock());
        const { result } = renderHook(() => useDayKey());

        expect(result.current).toBe('2026-11-13');

        vi.setSystemTime(OS_MS + 3 * DAY);
        act(() => window.dispatchEvent(new Event('focus')));

        expect(result.current).toBe('2026-11-13');
    });

    it('corrects the day once the first sync lands', async () => {
        vi.setSystemTime(OS_MS - DAY);
        const { result } = renderHook(() => useDayKey());

        expect(result.current).toBe('2026-11-12');

        await act(() => syncTrustedClock());

        expect(result.current).toBe('2026-11-13');
    });

    it('rolls over at trusted midnight, not OS midnight', async () => {
        await act(() => syncTrustedClock());
        const { result } = renderHook(() => useDayKey());

        act(() => advance(2 * HOUR - 1_000));
        expect(result.current).toBe('2026-11-13');

        act(() => advance(6_000));
        expect(result.current).toBe('2026-11-14');
    });
});

describe('elapsed time from trusted time', () => {
    it('useTrayElapsed ignores an OS clock change', async () => {
        await act(() => syncTrustedClock());
        let latest;
        const session = {
            taskId: 1,
            taskTitle: 'Task',
            projectName: 'Project',
            durationMs: 12_000,
            runningSince: TRUSTED_MS - 3_000,
            dailyBaselineMs: 300_000
        };

        function Probe() {
            latest = useTrayElapsed(session, 'running');

            return null;
        }

        render(<Probe />);
        expect(latest).toBe(300_000 + 12_000 + 3_000);

        vi.setSystemTime(OS_MS + HOUR);
        act(() => advance(1_000));

        expect(latest).toBe(300_000 + 12_000 + 4_000);
    });

    it('useTracking ignores an OS clock change', async () => {
        const snapshot = {
            status: 'running',
            durationMs: 20_000,
            runningSince: TRUSTED_MS - 5_000
        };
        installApi({
            tracking: {
                getState: () => Promise.resolve({ ok: true, tracking: snapshot }),
                onStateChanged: () => () => {}
            }
        });
        await act(() => syncTrustedClock());

        const { result } = renderHook(() => useTracking());
        await flush();

        expect(result.current.elapsedMs).toBe(25_000);

        vi.setSystemTime(OS_MS - DAY);
        act(() => advance(1_000));

        expect(result.current.elapsedMs).toBe(26_000);
    });
});
