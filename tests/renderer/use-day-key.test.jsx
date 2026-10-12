import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import useDayKey from '@/renderer/hooks/use-day-key';

describe('useDayKey', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 9, 12, 23, 59, 0));
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it("returns today's local day key", () => {
        const { result } = renderHook(() => useDayKey());

        expect(result.current).toBe('2026-10-12');
    });

    it('moves to the next day shortly after local midnight, and again the night after', () => {
        const { result } = renderHook(() => useDayKey());

        act(() => vi.advanceTimersByTime(60_000));
        expect(result.current).toBe('2026-10-12');

        act(() => vi.advanceTimersByTime(5_000));
        expect(result.current).toBe('2026-10-13');

        act(() => vi.advanceTimersByTime(24 * 60 * 60 * 1000));
        expect(result.current).toBe('2026-10-14');
    });

    it('catches up on window focus when the timer missed midnight (sleep)', () => {
        const { result } = renderHook(() => useDayKey());

        vi.setSystemTime(new Date(2026, 9, 13, 8, 0, 0));
        act(() => window.dispatchEvent(new Event('focus')));

        expect(result.current).toBe('2026-10-13');
    });

    it('stops listening once unmounted', () => {
        const removeSpy = vi.spyOn(window, 'removeEventListener');
        const { unmount } = renderHook(() => useDayKey());

        unmount();

        expect(removeSpy).toHaveBeenCalledWith('focus', expect.any(Function));
        expect(vi.getTimerCount()).toBe(0);
    });
});
