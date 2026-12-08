import { describe, expect, it } from 'vitest';
import { insertInOrder, orderTodayTasks, removeFromOrder } from '@/renderer/lib/today-plan';

const task = (id) => ({ id, title: `Task ${id}` });

describe('orderTodayTasks', () => {
    it('puts the stored order first, then the rest in task list order', () => {
        const pinned = [task(1), task(2), task(3), task(4)];

        expect(orderTodayTasks(pinned, [3, 1]).map((t) => t.id)).toEqual([3, 1, 2, 4]);
    });

    it('skips stored ids that are not pinned', () => {
        expect(orderTodayTasks([task(1), task(2)], [9, 2, 7]).map((t) => t.id)).toEqual([2, 1]);
    });

    it('ignores duplicate stored ids', () => {
        expect(orderTodayTasks([task(1), task(2)], [2, 2, 1]).map((t) => t.id)).toEqual([2, 1]);
    });

    it('keeps task list order with no stored order', () => {
        expect(orderTodayTasks([task(5), task(4)], []).map((t) => t.id)).toEqual([5, 4]);
    });
});

describe('insertInOrder', () => {
    it('inserts before a target', () => {
        expect(insertInOrder([1, 2, 3], 9, 2, 'before')).toEqual([1, 9, 2, 3]);
    });

    it('inserts after a target', () => {
        expect(insertInOrder([1, 2, 3], 9, 2, 'after')).toEqual([1, 2, 9, 3]);
    });

    it('appends for the empty card or a missing target', () => {
        expect(insertInOrder([1, 2], 9, 'empty', 'after')).toEqual([1, 2, 9]);
        expect(insertInOrder([1, 2], 9, 42, 'before')).toEqual([1, 2, 9]);
        expect(insertInOrder([1, 2], 9)).toEqual([1, 2, 9]);
    });

    it('moves an id already in the order instead of duplicating it', () => {
        expect(insertInOrder([1, 2, 3], 3, 1, 'before')).toEqual([3, 1, 2]);
        expect(insertInOrder([1, 2, 3], 1, 3, 'after')).toEqual([2, 3, 1]);
    });

    it('does not mutate the input', () => {
        const order = [1, 2];
        insertInOrder(order, 3, 1, 'before');

        expect(order).toEqual([1, 2]);
    });
});

describe('removeFromOrder', () => {
    it('removes the id', () => {
        expect(removeFromOrder([1, 2, 3], 2)).toEqual([1, 3]);
    });

    it('returns the same ids when the id is absent', () => {
        expect(removeFromOrder([1, 2], 9)).toEqual([1, 2]);
    });
});
