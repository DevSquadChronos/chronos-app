import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useSystemMessage from '@/renderer/hooks/use-system-message';

const KEY = 'chronos-system-message';
const TODAY = '2026-11-11';

function stored() {
    return JSON.parse(localStorage.getItem(KEY));
}

function seed(record) {
    localStorage.setItem(KEY, JSON.stringify(record));
}

describe('useSystemMessage', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 10, 11, 15, 0, 0));
        localStorage.clear();
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
        vi.useRealTimers();
        localStorage.clear();
    });

    describe('first show', () => {
        it('picks a message and persists the record', () => {
            vi.spyOn(Math, 'random').mockReturnValue(0);

            const { result } = renderHook(() => useSystemMessage());

            expect(result.current.message.id).toBe('motivation-small-steps');
            expect(stored()).toEqual({
                day: TODAY,
                hidden: false,
                currentId: 'motivation-small-steps',
                recentIds: ['motivation-small-steps']
            });
        });

        it('never picks a Good morning message in the afternoon', () => {
            for (let i = 0; i < 50; i++) {
                localStorage.clear();

                const { result, unmount } = renderHook(() => useSystemMessage());

                expect(result.current.message.category).not.toBe('morning');
                unmount();
            }
        });
    });

    describe('same day', () => {
        it('keeps the same message when remounted without a new pick', () => {
            const random = vi.spyOn(Math, 'random').mockReturnValue(0);
            const first = renderHook(() => useSystemMessage());
            const firstId = first.result.current.message.id;

            first.unmount();
            random.mockClear();
            random.mockReturnValue(0.99);

            const second = renderHook(() => useSystemMessage());

            expect(second.result.current.message.id).toBe(firstId);
            expect(random).not.toHaveBeenCalled();
        });

        it('keeps a stored message and history exactly as saved', () => {
            seed({
                day: TODAY,
                hidden: false,
                currentId: 'fun-sloths',
                recentIds: ['fun-stretch', 'fun-sloths']
            });

            const { result } = renderHook(() => useSystemMessage());

            expect(result.current.message.id).toBe('fun-sloths');
            expect(stored().recentIds).toEqual(['fun-stretch', 'fun-sloths']);
        });
    });

    describe('stored state that cannot be trusted', () => {
        it.each([
            ['malformed JSON', '{nope'],
            ['a non-object', '"x"'],
            ['a null record', 'null'],
            ['a missing day', JSON.stringify({ hidden: false, currentId: null, recentIds: [] })],
            [
                'a non-boolean hidden',
                JSON.stringify({ day: TODAY, hidden: 'no', currentId: null, recentIds: [] })
            ],
            [
                'an unknown currentId',
                JSON.stringify({ day: TODAY, hidden: false, currentId: 'x', recentIds: [] })
            ],
            [
                'an unknown id in recentIds',
                JSON.stringify({ day: TODAY, hidden: false, currentId: null, recentIds: ['x'] })
            ],
            [
                'non-array recentIds',
                JSON.stringify({ day: TODAY, hidden: false, currentId: null, recentIds: 'a' })
            ],
            [
                'more than 5 recentIds',
                JSON.stringify({
                    day: TODAY,
                    hidden: false,
                    currentId: 'fun-sloths',
                    recentIds: [
                        'fun-sloths',
                        'fun-stretch',
                        'fun-pizza',
                        'fun-socks',
                        'fun-trex',
                        'fun-hydration'
                    ]
                })
            ]
        ])('falls back to a fresh pick on %s', (_label, raw) => {
            localStorage.setItem(KEY, raw);
            vi.spyOn(Math, 'random').mockReturnValue(0);

            const { result } = renderHook(() => useSystemMessage());

            expect(result.current.message.id).toBe('motivation-small-steps');
            expect(stored()).toEqual({
                day: TODAY,
                hidden: false,
                currentId: 'motivation-small-steps',
                recentIds: ['motivation-small-steps']
            });
        });

        it('still returns a message when storage cannot be written', () => {
            vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
                throw new Error('quota');
            });
            vi.spyOn(console, 'warn').mockImplementation(() => {});

            const { result } = renderHook(() => useSystemMessage());

            expect(result.current.message).toBeTruthy();
        });

        it('still returns a message when storage cannot be read', () => {
            vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
                throw new Error('denied');
            });

            const { result } = renderHook(() => useSystemMessage());

            expect(result.current.message).toBeTruthy();
        });
    });

    describe('next', () => {
        it('replaces the message, persists it and appends it to the history', () => {
            const random = vi.spyOn(Math, 'random').mockReturnValue(0);
            const { result } = renderHook(() => useSystemMessage());

            random.mockReturnValue(0);
            act(() => result.current.next());

            expect(result.current.message.id).toBe('motivation-got-this');
            expect(stored()).toEqual({
                day: TODAY,
                hidden: false,
                currentId: 'motivation-got-this',
                recentIds: ['motivation-small-steps', 'motivation-got-this']
            });
        });

        it('keeps only the last 5 messages in the history', () => {
            const { result } = renderHook(() => useSystemMessage());

            for (let i = 0; i < 12; i++) {
                act(() => result.current.next());
            }

            expect(stored().recentIds).toHaveLength(5);
            expect(stored().recentIds.at(-1)).toBe(result.current.message.id);
        });

        it('never repeats any of the previous 5 messages', () => {
            const { result } = renderHook(() => useSystemMessage());
            const shown = [result.current.message.id];

            for (let i = 0; i < 50; i++) {
                act(() => result.current.next());
                shown.push(result.current.message.id);
            }

            shown.forEach((id, index) => {
                expect(shown.slice(Math.max(0, index - 5), index)).not.toContain(id);
            });
        });

        it('never switches to a Good morning message in the afternoon', () => {
            const { result } = renderHook(() => useSystemMessage());

            for (let i = 0; i < 100; i++) {
                act(() => result.current.next());

                expect(result.current.message.category).not.toBe('morning');
            }
        });

        it('can switch to a Good morning message in the morning', () => {
            vi.setSystemTime(new Date(2026, 10, 11, 9, 0, 0));

            const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
            const { result } = renderHook(() => useSystemMessage());

            random.mockReturnValue(0);
            act(() => result.current.next());

            expect(result.current.message.id).toBe('morning-coffee-first');
        });
    });

    describe('hide', () => {
        it('clears the message and persists the hidden day', () => {
            vi.spyOn(Math, 'random').mockReturnValue(0);
            const { result } = renderHook(() => useSystemMessage());

            act(() => result.current.hide());

            expect(result.current.message).toBeNull();
            expect(stored()).toEqual({
                day: TODAY,
                hidden: true,
                currentId: 'motivation-small-steps',
                recentIds: ['motivation-small-steps']
            });
        });

        it('stays hidden after a remount the same day without using a history slot', () => {
            const random = vi.spyOn(Math, 'random').mockReturnValue(0);
            const first = renderHook(() => useSystemMessage());

            act(() => first.result.current.hide());
            first.unmount();
            random.mockClear();

            const second = renderHook(() => useSystemMessage());

            expect(second.result.current.message).toBeNull();
            expect(random).not.toHaveBeenCalled();
            expect(stored().recentIds).toEqual(['motivation-small-steps']);
        });

        it('shows again with a new message after local midnight and keeps the history', () => {
            vi.setSystemTime(new Date(2026, 10, 11, 23, 59, 0));
            vi.spyOn(Math, 'random').mockReturnValue(0);

            const { result } = renderHook(() => useSystemMessage());

            act(() => result.current.hide());
            expect(result.current.message).toBeNull();

            act(() => vi.advanceTimersByTime(65_000));

            expect(result.current.message.id).toBe('morning-coffee-first');
            expect(stored()).toEqual({
                day: '2026-11-12',
                hidden: false,
                currentId: 'morning-coffee-first',
                recentIds: ['motivation-small-steps', 'morning-coffee-first']
            });
        });

        it('resets a hidden record stored on a previous day', () => {
            seed({
                day: '2026-11-10',
                hidden: true,
                currentId: 'fun-sloths',
                recentIds: ['fun-sloths']
            });

            const { result } = renderHook(() => useSystemMessage());

            expect(result.current.message).toBeTruthy();
            expect(stored().hidden).toBe(false);
        });
    });

    describe('day change', () => {
        it('picks a new message after local midnight and keeps the history', () => {
            vi.setSystemTime(new Date(2026, 10, 11, 23, 59, 0));
            vi.spyOn(Math, 'random').mockReturnValue(0);

            const { result } = renderHook(() => useSystemMessage());

            expect(result.current.message.id).toBe('motivation-small-steps');

            act(() => vi.advanceTimersByTime(65_000));

            expect(result.current.message.id).toBe('morning-coffee-first');
            expect(stored()).toEqual({
                day: '2026-11-12',
                hidden: false,
                currentId: 'morning-coffee-first',
                recentIds: ['motivation-small-steps', 'morning-coffee-first']
            });
        });

        it('treats a record from a previous day as stale and keeps only its history', () => {
            seed({
                day: '2026-11-10',
                hidden: false,
                currentId: 'fun-sloths',
                recentIds: ['fun-sloths']
            });
            vi.spyOn(Math, 'random').mockReturnValue(0);

            const { result } = renderHook(() => useSystemMessage());

            expect(result.current.message.id).toBe('motivation-small-steps');
            expect(stored().day).toBe(TODAY);
            expect(stored().recentIds).toEqual(['fun-sloths', 'motivation-small-steps']);
        });
    });
});
