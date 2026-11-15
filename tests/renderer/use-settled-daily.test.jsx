import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import useSettledDaily from '@/renderer/hooks/use-settled-daily';

const KEY = 'chronos-settled-today:acme';
const DAY = '2026-10-12';
const NOW = new Date(2026, 9, 12, 14, 0);

function setup(props = { slug: 'acme', dayKey: DAY, taskId: null, liveMs: 0 }) {
    return renderHook(
        ({ slug, dayKey, taskId, liveMs }) => useSettledDaily(slug, dayKey, taskId, liveMs),
        { initialProps: props }
    );
}

function stored() {
    return JSON.parse(localStorage.getItem(KEY));
}

describe('useSettledDaily (DTT-280)', () => {
    beforeEach(() => {
        localStorage.clear();
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        vi.restoreAllMocks();
        localStorage.clear();
    });

    it('knows nothing before a task was tracked', () => {
        const { result } = setup();

        expect(result.current(501)).toBe(0);
    });

    it('settles the live total of a task once tracking moves away from it', () => {
        const { result, rerender } = setup({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 0 });

        rerender({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 600_000 });
        rerender({ slug: 'acme', dayKey: DAY, taskId: 502, liveMs: 5_000 });

        expect(result.current(501)).toBe(600_000);
        expect(result.current(502)).toBe(0);
    });

    it('settles the task when tracking stops', () => {
        const { result, rerender } = setup({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 0 });

        rerender({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 90_000 });
        rerender({ slug: 'acme', dayKey: DAY, taskId: null, liveMs: 0 });

        expect(result.current(501)).toBe(90_000);
        expect(stored()).toEqual({
            day: DAY,
            byTaskId: { 501: { ms: 90_000, at: NOW.getTime() } }
        });
    });

    it('settles the running task when the window is hidden', () => {
        setup({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 120_000 });

        window.dispatchEvent(new Event('pagehide'));

        expect(stored().byTaskId[501].ms).toBe(120_000);
    });

    it('settles the running task when the hook unmounts', () => {
        const { unmount } = setup({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 30_000 });

        unmount();

        expect(stored().byTaskId[501].ms).toBe(30_000);
    });

    it('reads a total stored earlier today', () => {
        localStorage.setItem(
            KEY,
            JSON.stringify({ day: DAY, byTaskId: { 501: { ms: 45_000, at: NOW.getTime() } } })
        );

        const { result } = setup();

        expect(result.current(501)).toBe(45_000);
    });

    it('stops using a settled total once the server has had time to catch up', () => {
        localStorage.setItem(
            KEY,
            JSON.stringify({ day: DAY, byTaskId: { 501: { ms: 45_000, at: NOW.getTime() } } })
        );

        const { result } = setup();

        expect(result.current(501)).toBe(45_000);

        vi.setSystemTime(new Date(NOW.getTime() + 10 * 60_000 + 1));

        expect(result.current(501)).toBe(0);
    });

    it('ignores totals stored on another day', () => {
        localStorage.setItem(
            KEY,
            JSON.stringify({
                day: '2026-10-11',
                byTaskId: { 501: { ms: 45_000, at: NOW.getTime() } }
            })
        );

        const { result } = setup();

        expect(result.current(501)).toBe(0);
    });

    it('drops the previous day when the day rolls over', () => {
        const { result, rerender } = setup({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 0 });

        rerender({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 60_000 });
        rerender({ slug: 'acme', dayKey: DAY, taskId: null, liveMs: 0 });
        rerender({ slug: 'acme', dayKey: '2026-10-13', taskId: null, liveMs: 0 });

        expect(result.current(501)).toBe(0);
    });

    it('keeps each organization apart', () => {
        const { result, rerender } = setup({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 0 });

        rerender({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 60_000 });
        rerender({ slug: 'acme', dayKey: DAY, taskId: null, liveMs: 0 });
        rerender({ slug: 'globex', dayKey: DAY, taskId: null, liveMs: 0 });

        expect(result.current(501)).toBe(0);
    });

    it.each([
        ['malformed JSON', '{nope'],
        ['a non-object', '"x"'],
        ['a missing day', JSON.stringify({ byTaskId: { 501: { ms: 1, at: 1 } } })],
        ['a non-object byTaskId', JSON.stringify({ day: DAY, byTaskId: 5 })],
        [
            'a negative total',
            JSON.stringify({ day: DAY, byTaskId: { 501: { ms: -1, at: NOW.getTime() } } })
        ],
        ['a bare number total', JSON.stringify({ day: DAY, byTaskId: { 501: 5000 } })],
        [
            'a non-integer id',
            JSON.stringify({ day: DAY, byTaskId: { x: { ms: 1, at: NOW.getTime() } } })
        ]
    ])('reads %s as no totals', (_label, raw) => {
        localStorage.setItem(KEY, raw);

        const { result } = setup();

        expect(result.current(501)).toBe(0);
    });

    it('survives storage that throws on write', () => {
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('quota');
        });

        const { result, rerender } = setup({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 0 });

        rerender({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 60_000 });
        rerender({ slug: 'acme', dayKey: DAY, taskId: null, liveMs: 0 });

        expect(result.current(501)).toBe(60_000);
    });
});
