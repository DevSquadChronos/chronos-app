import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setActiveTimeZone } from '@/helpers/timezone';
import useDayKey from '@/renderer/hooks/use-day-key';
import { WithTimezone } from './test-utils/providers';

describe('useDayKey', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 9, 12, 23, 59, 0));
    });

    afterEach(() => {
        setActiveTimeZone(null);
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

    it("returns the day of the effective timezone, not the computer's", () => {
        vi.setSystemTime(new Date('2026-10-12T20:00:00Z'));
        setActiveTimeZone('Asia/Tokyo');

        const { result } = renderHook(() => useDayKey());

        expect(result.current).toBe('2026-10-13');
    });

    it('rolls over at midnight of the effective timezone', () => {
        vi.setSystemTime(new Date('2026-10-12T14:59:00Z'));
        setActiveTimeZone('Asia/Tokyo');

        const { result } = renderHook(() => useDayKey());

        expect(result.current).toBe('2026-10-12');

        act(() => vi.advanceTimersByTime(65_000));

        expect(result.current).toBe('2026-10-13');
    });

    it('moves to the new day as soon as the timezone changes', async () => {
        vi.setSystemTime(new Date('2026-10-12T20:00:00Z'));
        let pushed;
        window.api = {
            timezone: {
                getEffective: vi.fn().mockResolvedValue(null),
                onChanged: vi.fn((callback) => {
                    pushed = callback;

                    return () => {};
                })
            }
        };

        const { result } = renderHook(() => useDayKey(), { wrapper: WithTimezone });

        await act(async () => {});
        act(() => pushed('Asia/Tokyo'));

        expect(result.current).toBe('2026-10-13');

        act(() => pushed('America/Los_Angeles'));

        expect(result.current).toBe('2026-10-12');
        delete window.api;
    });
});
