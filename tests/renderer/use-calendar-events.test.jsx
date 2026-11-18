import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useCalendarEvents from '@/renderer/hooks/use-calendar-events';

const EVENT = {
    id: 'a1',
    name: 'Sprint planning',
    startsAt: '2026-11-06T15:30:00.000Z',
    endsAt: '2026-11-06T16:30:00.000Z'
};

function mockList(...results) {
    const listEvents = vi.fn();

    for (const result of results) {
        listEvents.mockResolvedValueOnce(result);
    }

    listEvents.mockResolvedValue(results.at(-1));
    window.api = { calendar: { listEvents } };

    return listEvents;
}

async function renderEvents(dayKey = '2026-11-06') {
    const hook = renderHook(({ day }) => useCalendarEvents(day), {
        initialProps: { day: dayKey }
    });

    await act(async () => {});

    return hook;
}

describe('useCalendarEvents (DTT-178)', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        delete window.api;
    });

    it('starts loading, then lists the events of a connected calendar', async () => {
        let resolve;
        window.api = {
            calendar: { listEvents: vi.fn(() => new Promise((done) => (resolve = done))) }
        };
        const { result } = renderHook(() => useCalendarEvents('2026-11-06'));

        expect(result.current.status).toBe('loading');

        await act(async () => resolve({ ok: true, connected: true, events: [EVENT] }));

        expect(result.current.status).toBe('ready');
        expect(result.current.events).toEqual([EVENT]);
    });

    it('says when the calendar is not connected', async () => {
        mockList({ ok: true, connected: false, events: [] });
        const { result } = await renderEvents();

        expect(result.current.status).toBe('not_connected');
        expect(result.current.events).toEqual([]);
    });

    it('reports an error when the first load fails', async () => {
        mockList({ ok: false, error: { code: 'network_error' } });
        const { result } = await renderEvents();

        expect(result.current.status).toBe('error');
        expect(result.current.events).toEqual([]);
    });

    it('reports an error when the bridge call rejects', async () => {
        window.api = { calendar: { listEvents: vi.fn().mockRejectedValue(new Error('boom')) } };
        const { result } = await renderEvents();

        expect(result.current.status).toBe('error');
    });

    it('keeps the last events when a later load fails', async () => {
        const listEvents = mockList(
            { ok: true, connected: true, events: [EVENT] },
            { ok: false, error: { code: 'network_error' } }
        );
        const { result } = await renderEvents();

        await act(async () => window.dispatchEvent(new Event('focus')));

        expect(listEvents).toHaveBeenCalledTimes(2);
        expect(result.current.status).toBe('ready');
        expect(result.current.events).toEqual([EVENT]);
    });

    it('switches to the connect prompt when access is lost', async () => {
        mockList(
            { ok: true, connected: true, events: [EVENT] },
            { ok: true, connected: false, events: [] }
        );
        const { result } = await renderEvents();

        await act(async () => result.current.reload());

        expect(result.current.status).toBe('not_connected');
        expect(result.current.events).toEqual([]);
    });

    it('reloads when the window regains focus', async () => {
        const listEvents = mockList({ ok: true, connected: true, events: [] });
        await renderEvents();

        await act(async () => window.dispatchEvent(new Event('focus')));

        expect(listEvents).toHaveBeenCalledTimes(2);
    });

    it('reloads when the local day changes', async () => {
        const listEvents = mockList({ ok: true, connected: true, events: [] });
        const { rerender } = await renderEvents('2026-11-06');

        rerender({ day: '2026-11-07' });
        await act(async () => {});

        expect(listEvents).toHaveBeenCalledTimes(2);
    });

    it('reloads every 15 minutes', async () => {
        const listEvents = mockList({ ok: true, connected: true, events: [] });
        await renderEvents();

        await act(async () => vi.advanceTimersByTime(15 * 60_000 - 1));
        expect(listEvents).toHaveBeenCalledTimes(1);

        await act(async () => vi.advanceTimersByTime(1));
        expect(listEvents).toHaveBeenCalledTimes(2);
    });

    it('stops reloading once unmounted', async () => {
        const listEvents = mockList({ ok: true, connected: true, events: [] });
        const { unmount } = await renderEvents();

        unmount();
        window.dispatchEvent(new Event('focus'));
        vi.advanceTimersByTime(30 * 60_000);

        expect(listEvents).toHaveBeenCalledTimes(1);
    });
});
