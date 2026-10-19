import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import useTodayOrder from '@/renderer/hooks/use-today-order';

const KEY = 'chronos-today-order:acme';

function setup(props = { slug: 'acme', dayKey: '2026-10-12' }) {
    return renderHook(({ slug, dayKey }) => useTodayOrder(slug, dayKey), { initialProps: props });
}

describe('useTodayOrder', () => {
    beforeEach(() => localStorage.clear());

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
        localStorage.clear();
    });

    it('reads the stored order for today', () => {
        localStorage.setItem(KEY, JSON.stringify({ day: '2026-10-12', taskIds: [3, 1] }));

        const { result } = setup();

        expect(result.current.order).toEqual([3, 1]);
    });

    it('ignores an order stored on another day', () => {
        localStorage.setItem(KEY, JSON.stringify({ day: '2026-10-11', taskIds: [3, 1] }));

        const { result } = setup();

        expect(result.current.order).toEqual([]);
    });

    it.each([
        ['malformed JSON', '{nope'],
        ['a non-object', '"x"'],
        ['a missing day', JSON.stringify({ taskIds: [1] })],
        ['non-array ids', JSON.stringify({ day: '2026-10-12', taskIds: '1,2' })],
        ['non-positive ids', JSON.stringify({ day: '2026-10-12', taskIds: [1, 0, -2] })],
        ['non-integer ids', JSON.stringify({ day: '2026-10-12', taskIds: [1, 2.5, '3'] })]
    ])('reads %s as an empty order', (_label, raw) => {
        localStorage.setItem(KEY, raw);

        const { result } = setup();

        expect(result.current.order).toEqual([]);
    });

    it('drops duplicate stored ids', () => {
        localStorage.setItem(KEY, JSON.stringify({ day: '2026-10-12', taskIds: [3, 3, 1] }));

        const { result } = setup();

        expect(result.current.order).toEqual([3, 1]);
    });

    it('persists a saved order for today', () => {
        const { result } = setup();

        act(() => result.current.saveOrder([1, 2]));
        act(() => result.current.saveOrder([3, 2]));

        expect(result.current.order).toEqual([3, 2]);
        expect(JSON.parse(localStorage.getItem(KEY))).toEqual({
            day: '2026-10-12',
            taskIds: [3, 2]
        });
    });

    it('keeps working in memory when storage throws', () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('blocked');
        });

        const { result } = setup();

        act(() => result.current.saveOrder([7]));

        expect(result.current.order).toEqual([7]);
    });

    it('switches entries with the organization', () => {
        localStorage.setItem(
            'chronos-today-order:other',
            JSON.stringify({ day: '2026-10-12', taskIds: [9] })
        );
        const { result, rerender } = setup();

        act(() => result.current.saveOrder([1]));
        rerender({ slug: 'other', dayKey: '2026-10-12' });

        expect(result.current.order).toEqual([9]);
    });

    it('starts empty when the day changes', () => {
        const { result, rerender } = setup();

        act(() => result.current.saveOrder([1]));
        rerender({ slug: 'acme', dayKey: '2026-10-13' });

        expect(result.current.order).toEqual([]);
    });

    it('holds no order without an organization', () => {
        const { result } = setup({ slug: null, dayKey: '2026-10-12' });

        act(() => result.current.saveOrder([1]));

        expect(result.current.order).toEqual([]);
    });
});
