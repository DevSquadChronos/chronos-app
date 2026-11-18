import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useSettledDaily from '@/renderer/hooks/use-settled-daily';

const KEY = 'chronos-settled-today:acme';
const DAY = '2026-10-12';
const NOW = new Date(2026, 9, 12, 14, 0);

function setup(props = { slug: 'acme', dayKey: DAY, taskId: null, liveMs: 0 }) {
    return renderHook(
        ({ slug, dayKey, taskId, liveMs, tasks = [] }) =>
            useSettledDaily(slug, dayKey, taskId, liveMs, tasks),
        { initialProps: props }
    );
}

function tasksAt(seconds) {
    return [{ id: 501, trackedSecondsToday: seconds }];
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
        expect(result.current(502)).toBe(1000);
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

    describe('a task tracked for under a second', () => {
        beforeEach(() => {
            localStorage.clear();
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(NOW);
        });

        afterEach(() => {
            cleanup();
            vi.useRealTimers();
            localStorage.clear();
        });

        it('settles at least one second when the live total is still zero', () => {
            const { result, rerender } = setup({
                slug: 'acme',
                dayKey: DAY,
                taskId: 501,
                liveMs: 0
            });

            rerender({ slug: 'acme', dayKey: DAY, taskId: 502, liveMs: 0 });

            expect(result.current(501)).toBe(1000);
        });

        it('keeps it while the server still reports nothing', () => {
            const { result, rerender } = setup({
                slug: 'acme',
                dayKey: DAY,
                taskId: 501,
                liveMs: 300
            });

            rerender({ slug: 'acme', dayKey: DAY, taskId: 502, liveMs: 0, tasks: tasksAt(0) });

            expect(result.current(501)).toBe(1000);
        });
    });

    describe('a task tracked for under a second keeps its <1m', () => {
        beforeEach(() => {
            localStorage.clear();
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(NOW);
        });

        afterEach(() => {
            cleanup();
            vi.useRealTimers();
            localStorage.clear();
        });

        function settleQuick() {
            const hook = setup({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 300 });

            hook.rerender({ slug: 'acme', dayKey: DAY, taskId: 502, liveMs: 0 });

            return hook;
        }

        it('survives the local overlay counting it, then the overlay going away', () => {
            const { result, rerender } = settleQuick();

            rerender({ slug: 'acme', dayKey: DAY, taskId: 502, liveMs: 0, tasks: tasksAt(1) });
            rerender({ slug: 'acme', dayKey: DAY, taskId: 502, liveMs: 0, tasks: tasksAt(0) });

            expect(result.current(501)).toBe(1000);
        });

        it('does not expire with the ten minute window', () => {
            const { result } = settleQuick();

            vi.setSystemTime(new Date(NOW.getTime() + 11 * 60_000));

            expect(result.current(501)).toBe(1000);
        });

        it('is remembered as soon as tracking starts, before leaving the task', () => {
            const { result } = setup({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 0 });

            expect(stored().byTaskId[501].ms).toBe(1000);
            expect(result.current(501)).toBe(1000);
        });

        it('never lowers a bigger settled total when tracking starts again', () => {
            localStorage.setItem(
                KEY,
                JSON.stringify({ day: DAY, byTaskId: { 501: { ms: 600_000, at: NOW.getTime() } } })
            );

            setup({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 0 });

            expect(stored().byTaskId[501].ms).toBe(600_000);
        });
    });

    describe('once the server has caught up', () => {
        function settle40m() {
            const hook = setup({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 0 });

            hook.rerender({ slug: 'acme', dayKey: DAY, taskId: 501, liveMs: 2_400_000 });
            hook.rerender({
                slug: 'acme',
                dayKey: DAY,
                taskId: null,
                liveMs: 0,
                tasks: tasksAt(0)
            });

            return hook;
        }

        it('keeps the settled total while the server is still behind', () => {
            const { result, rerender } = settle40m();

            rerender({ slug: 'acme', dayKey: DAY, taskId: null, liveMs: 0, tasks: tasksAt(1_200) });

            expect(result.current(501)).toBe(2_400_000);
        });

        it('drops it when the server reaches it, so a later lower value wins', () => {
            const { result, rerender } = settle40m();

            rerender({ slug: 'acme', dayKey: DAY, taskId: null, liveMs: 0, tasks: tasksAt(2_400) });
            rerender({ slug: 'acme', dayKey: DAY, taskId: null, liveMs: 0, tasks: tasksAt(600) });

            expect(result.current(501)).toBe(0);
            expect(stored().byTaskId[501]).toBeUndefined();
        });

        it('treats a server total within one second below it as caught up', () => {
            const { result, rerender } = settle40m();

            rerender({ slug: 'acme', dayKey: DAY, taskId: null, liveMs: 0, tasks: tasksAt(2_399) });

            expect(result.current(501)).toBe(0);
        });

        it('keeps the total when the server is more than one second below it', () => {
            const { result, rerender } = settle40m();

            rerender({ slug: 'acme', dayKey: DAY, taskId: null, liveMs: 0, tasks: tasksAt(2_398) });

            expect(result.current(501)).toBe(2_400_000);
        });

        it('leaves the totals of other tasks alone', () => {
            const { result, rerender } = settle40m();

            rerender({
                slug: 'acme',
                dayKey: DAY,
                taskId: null,
                liveMs: 0,
                tasks: [{ id: 502, trackedSecondsToday: 9_999 }]
            });

            expect(result.current(501)).toBe(2_400_000);
        });
    });
});
