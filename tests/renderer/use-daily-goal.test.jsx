import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useDailyGoal from '@/renderer/hooks/use-daily-goal';
import { LOAD_STATUS } from '@/renderer/lib/status';

function goalFor(date, overrides = {}) {
    return {
        date,
        timezone: 'UTC',
        goalSecondsNumerator: 28800,
        goalSecondsDenominator: 1,
        displayMinutes: 480,
        ...overrides
    };
}

function deferred() {
    let resolve;
    const promise = new Promise((done) => {
        resolve = done;
    });

    return { promise, resolve };
}

const TODAY = '2026-11-18';

describe('useDailyGoal', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
        vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        delete window.api;
    });

    function mockBridge(getDailyGoal) {
        window.api = { targetHours: { getDailyGoal } };
    }

    it('is loading until the first answer arrives', async () => {
        const pending = deferred();
        mockBridge(vi.fn(() => pending.promise));

        const { result } = renderHook(() => useDailyGoal('acme', 0));

        expect(result.current).toEqual({ goal: null, status: LOAD_STATUS.LOADING });

        await act(async () => {
            pending.resolve({ ok: true, goal: goalFor(TODAY) });
        });

        expect(result.current.status).toBe(LOAD_STATUS.READY);
        expect(result.current.goal).toEqual(goalFor(TODAY));
    });

    it('reports an error when the first request fails', async () => {
        mockBridge(vi.fn().mockResolvedValue({ ok: false, error: { code: 'network_error' } }));

        const { result } = renderHook(() => useDailyGoal('acme', 0));
        await act(async () => {});

        expect(result.current).toEqual({ goal: null, status: LOAD_STATUS.ERROR });
    });

    it('keeps the last goal when a later refetch fails', async () => {
        const getDailyGoal = vi
            .fn()
            .mockResolvedValueOnce({ ok: true, goal: goalFor(TODAY) })
            .mockResolvedValueOnce({ ok: false, error: { code: 'network_error' } });
        mockBridge(getDailyGoal);

        const { result, rerender } = renderHook(({ token }) => useDailyGoal('acme', token), {
            initialProps: { token: 0 }
        });
        await act(async () => {});

        rerender({ token: 1 });
        await act(async () => {});

        expect(getDailyGoal).toHaveBeenCalledTimes(2);
        expect(result.current.status).toBe(LOAD_STATUS.READY);
        expect(result.current.goal).toEqual(goalFor(TODAY));
    });

    it('replaces the goal when a refetch returns a new one', async () => {
        const getDailyGoal = vi
            .fn()
            .mockResolvedValueOnce({ ok: true, goal: goalFor(TODAY) })
            .mockResolvedValueOnce({
                ok: true,
                goal: goalFor(TODAY, { goalSecondsNumerator: 21600, displayMinutes: 360 })
            });
        mockBridge(getDailyGoal);

        const { result, rerender } = renderHook(({ token }) => useDailyGoal('acme', token), {
            initialProps: { token: 0 }
        });
        await act(async () => {});

        rerender({ token: 1 });
        await act(async () => {});

        expect(result.current.goal.displayMinutes).toBe(360);
    });

    it('never shows another organization goal while a switch is loading', async () => {
        const globex = deferred();
        const getDailyGoal = vi.fn((slug) =>
            slug === 'acme' ? Promise.resolve({ ok: true, goal: goalFor(TODAY) }) : globex.promise
        );
        mockBridge(getDailyGoal);

        const { result, rerender } = renderHook(({ slug }) => useDailyGoal(slug, 0), {
            initialProps: { slug: 'acme' }
        });
        await act(async () => {});

        expect(result.current.goal.displayMinutes).toBe(480);

        rerender({ slug: 'globex' });

        expect(result.current).toEqual({ goal: null, status: LOAD_STATUS.LOADING });

        await act(async () => {
            globex.resolve({
                ok: true,
                goal: goalFor(TODAY, { goalSecondsNumerator: 21600, displayMinutes: 360 })
            });
        });

        expect(result.current.goal.displayMinutes).toBe(360);
    });

    it('ignores a late answer for the organization the user already left', async () => {
        const acme = deferred();
        const getDailyGoal = vi.fn((slug) =>
            slug === 'acme'
                ? acme.promise
                : Promise.resolve({
                      ok: true,
                      goal: goalFor(TODAY, { goalSecondsNumerator: 21600, displayMinutes: 360 })
                  })
        );
        mockBridge(getDailyGoal);

        const { result, rerender } = renderHook(({ slug }) => useDailyGoal(slug, 0), {
            initialProps: { slug: 'acme' }
        });

        rerender({ slug: 'globex' });
        await act(async () => {});

        await act(async () => {
            acme.resolve({ ok: true, goal: goalFor(TODAY) });
        });

        expect(result.current.goal.displayMinutes).toBe(360);
    });

    it('remembers a goal per organization when switching back', async () => {
        const getDailyGoal = vi.fn((slug) =>
            Promise.resolve(
                slug === 'acme'
                    ? { ok: true, goal: goalFor(TODAY) }
                    : { ok: false, error: { code: 'network_error' } }
            )
        );
        mockBridge(getDailyGoal);

        const { result, rerender } = renderHook(({ slug }) => useDailyGoal(slug, 0), {
            initialProps: { slug: 'acme' }
        });
        await act(async () => {});

        rerender({ slug: 'globex' });
        await act(async () => {});

        expect(result.current.status).toBe(LOAD_STATUS.ERROR);

        rerender({ slug: 'acme' });

        expect(result.current.goal.displayMinutes).toBe(480);
    });

    it('does not ask without an organization', async () => {
        const getDailyGoal = vi.fn();
        mockBridge(getDailyGoal);

        renderHook(() => useDailyGoal(null, 0));
        await act(async () => {});

        expect(getDailyGoal).not.toHaveBeenCalled();
    });

    describe('refetch triggers', () => {
        const NEXT_DAY = '2026-11-19';
        const HOUR_MS = 3_600_000;

        it('refetches when the window regains focus', async () => {
            const getDailyGoal = vi.fn().mockResolvedValue({ ok: true, goal: goalFor(TODAY) });
            mockBridge(getDailyGoal);

            renderHook(() => useDailyGoal('acme', 0));
            await act(async () => {});
            await act(async () => {
                await vi.advanceTimersByTimeAsync(6_000);
            });

            await act(async () => {
                window.dispatchEvent(new Event('focus'));
            });

            expect(getDailyGoal).toHaveBeenCalledTimes(2);
        });

        it('skips a focus refetch within 5 seconds of the last request', async () => {
            const getDailyGoal = vi.fn().mockResolvedValue({ ok: true, goal: goalFor(TODAY) });
            mockBridge(getDailyGoal);

            renderHook(() => useDailyGoal('acme', 0));
            await act(async () => {});
            await act(async () => {
                await vi.advanceTimersByTimeAsync(2_000);
            });

            await act(async () => {
                window.dispatchEvent(new Event('focus'));
            });

            expect(getDailyGoal).toHaveBeenCalledTimes(1);
        });

        it('skips a focus refetch while a request is still in flight', async () => {
            const getDailyGoal = vi.fn(() => new Promise(() => {}));
            mockBridge(getDailyGoal);

            renderHook(() => useDailyGoal('acme', 0));
            await act(async () => {
                await vi.advanceTimersByTimeAsync(6_000);
            });

            await act(async () => {
                window.dispatchEvent(new Event('focus'));
            });

            expect(getDailyGoal).toHaveBeenCalledTimes(1);
        });

        it('stops listening for focus after unmount', async () => {
            const getDailyGoal = vi.fn().mockResolvedValue({ ok: true, goal: goalFor(TODAY) });
            mockBridge(getDailyGoal);

            const { unmount } = renderHook(() => useDailyGoal('acme', 0));
            await act(async () => {});
            unmount();
            await act(async () => {
                await vi.advanceTimersByTimeAsync(6_000);
                window.dispatchEvent(new Event('focus'));
            });

            expect(getDailyGoal).toHaveBeenCalledTimes(1);
        });

        it('refetches after the next midnight in the goal timezone', async () => {
            const getDailyGoal = vi
                .fn()
                .mockResolvedValueOnce({ ok: true, goal: goalFor(TODAY) })
                .mockResolvedValue({ ok: true, goal: goalFor(NEXT_DAY) });
            mockBridge(getDailyGoal);

            const { result } = renderHook(() => useDailyGoal('acme', 0));
            await act(async () => {});

            expect(result.current.goal.date).toBe(TODAY);

            await act(async () => {
                await vi.advanceTimersByTimeAsync(12 * HOUR_MS + 5_000);
            });

            expect(getDailyGoal.mock.calls.length).toBeGreaterThan(1);
            expect(result.current.status).toBe(LOAD_STATUS.READY);
            expect(result.current.goal.date).toBe(NEXT_DAY);
        });

        it('stops treating a kept goal as current once its day has passed', async () => {
            const getDailyGoal = vi
                .fn()
                .mockResolvedValueOnce({ ok: true, goal: goalFor(TODAY) })
                .mockResolvedValue({ ok: false, error: { code: 'network_error' } });
            mockBridge(getDailyGoal);

            const { result } = renderHook(() => useDailyGoal('acme', 0));
            await act(async () => {});

            expect(result.current.status).toBe(LOAD_STATUS.READY);

            await act(async () => {
                await vi.advanceTimersByTimeAsync(12 * HOUR_MS + 5_000);
            });

            expect(result.current).toEqual({ goal: null, status: LOAD_STATUS.ERROR });
        });

        it('recovers when a later refetch succeeds after the kept goal expired', async () => {
            const getDailyGoal = vi
                .fn()
                .mockResolvedValueOnce({ ok: true, goal: goalFor(TODAY) })
                .mockResolvedValueOnce({ ok: false, error: { code: 'network_error' } })
                .mockResolvedValue({ ok: true, goal: goalFor(NEXT_DAY) });
            mockBridge(getDailyGoal);

            const { result, rerender } = renderHook(({ token }) => useDailyGoal('acme', token), {
                initialProps: { token: 0 }
            });
            await act(async () => {});
            await act(async () => {
                await vi.advanceTimersByTimeAsync(12 * HOUR_MS + 5_000);
            });

            rerender({ token: 1 });
            await act(async () => {});

            expect(result.current.status).toBe(LOAD_STATUS.READY);
            expect(result.current.goal.date).toBe(NEXT_DAY);
        });
    });
});
