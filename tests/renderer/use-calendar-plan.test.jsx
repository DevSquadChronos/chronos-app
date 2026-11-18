import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useCalendarPlan from '@/renderer/hooks/use-calendar-plan';

const NOW = new Date(2026, 10, 6, 14, 0);

function at(day, hours, minutes = 0) {
    return new Date(2026, 10, day, hours, minutes).toISOString();
}

const EVENTS = [
    { id: 'a1', name: 'Daily standup', startsAt: at(6, 9, 30), endsAt: at(6, 9, 45) },
    { id: 'b2', name: 'Client check-in', startsAt: at(7, 11), endsAt: at(7, 11, 30) }
];

function eventTask(id, eventId, overrides = {}) {
    return {
        id,
        title: `Event task ${id}`,
        jiraKey: null,
        project: { id: 57, name: 'Google Calendar' },
        trackedSecondsToday: 0,
        lastTrackedAt: null,
        requestedBy: null,
        pinnedToday: false,
        calendarEventId: eventId,
        ...overrides
    };
}

function mockApi({ createEventTask } = {}) {
    window.api = {
        calendar: {
            listEvents: vi.fn().mockResolvedValue({ ok: true, connected: true, events: EVENTS }),
            createEventTask:
                createEventTask ??
                vi.fn().mockResolvedValue({ ok: true, task: eventTask(812, 'a1') })
        },
        webApp: { openIntegrations: vi.fn() }
    };
}

function baseProps(overrides = {}) {
    return {
        organizationSlug: 'acme',
        dayKey: '2026-11-06',
        tasks: [],
        isPinned: () => false,
        dailyMs: {},
        trackedTaskId: null,
        searchTerm: '',
        addTask: vi.fn(),
        selectTask: vi.fn(),
        togglePin: vi.fn(),
        pinInToday: vi.fn(),
        notify: vi.fn(),
        ...overrides
    };
}

async function renderPlan(overrides = {}) {
    const props = baseProps(overrides);
    const hook = renderHook((current) => useCalendarPlan(current), { initialProps: props });

    await act(async () => {});

    return { ...hook, props };
}

function rowIds(result) {
    return result.current.rows.map((row) => row.rowId);
}

function rowTask(result, eventId) {
    return result.current.rows.find((row) => row.event.id === eventId).task;
}

describe('useCalendarPlan rows (DTT-178)', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
        mockApi();
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        delete window.api;
    });

    it('builds one Google Calendar row per event, with time range and day', async () => {
        const { result } = await renderPlan();

        expect(rowIds(result)).toEqual(['calendar:a1', 'calendar:b2']);
        expect(result.current.rows[0]).toMatchObject({
            task: {
                id: 'calendar:a1',
                title: 'Daily standup',
                jiraKey: null,
                project: { name: 'Google Calendar' }
            },
            timeLabel: '9:30 – 9:45',
            relativeDay: 'Today'
        });
        expect(result.current.rows[1].relativeDay).toBe('Tomorrow');
    });

    it('keeps the row of an event whose task has no time today', async () => {
        const { result } = await renderPlan({ tasks: [eventTask(812, 'a1')] });

        expect(rowIds(result)).toEqual(['calendar:a1', 'calendar:b2']);
    });

    it.each([
        ['tracked right now', { trackedTaskId: 812 }],
        ['tracked earlier today', { dailyMs: { 812: 60_000 } }],
        ['last tracked today', { tasks: [eventTask(812, 'a1', { lastTrackedAt: at(6, 10) })] }]
    ])('hides the row of an event whose task was %s', async (_label, overrides) => {
        const { result } = await renderPlan({ tasks: [eventTask(812, 'a1')], ...overrides });

        expect(rowIds(result)).toEqual(['calendar:b2']);
    });

    it('shows the row again when its task was last tracked on an earlier day', async () => {
        const { result } = await renderPlan({
            tasks: [eventTask(812, 'a1', { lastTrackedAt: at(5, 10) })]
        });

        expect(rowIds(result)).toEqual(['calendar:a1', 'calendar:b2']);
    });
});

describe('useCalendarPlan start (DTT-178)', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        delete window.api;
    });

    it('starts the task the event already has without asking Chronos', async () => {
        mockApi();
        const task = eventTask(812, 'a1');
        const { result, props } = await renderPlan({ tasks: [task] });

        await act(async () => result.current.select(rowTask(result, 'a1')));

        expect(window.api.calendar.createEventTask).not.toHaveBeenCalled();
        expect(props.selectTask).toHaveBeenCalledWith('recently-timed', task);
    });

    it('turns the event into a task, adds it to the list, then starts it', async () => {
        mockApi();
        const { result, props } = await renderPlan();

        await act(async () => result.current.select(rowTask(result, 'a1')));

        expect(window.api.calendar.createEventTask).toHaveBeenCalledWith('acme', 'a1');
        expect(props.addTask).toHaveBeenCalledWith(eventTask(812, 'a1'));
        expect(props.selectTask).toHaveBeenCalledWith('recently-timed', eventTask(812, 'a1'));
        expect(props.addTask.mock.invocationCallOrder[0]).toBeLessThan(
            props.selectTask.mock.invocationCallOrder[0]
        );
    });

    it('asks Chronos once when the event is clicked twice', async () => {
        let resolve;
        mockApi({ createEventTask: vi.fn(() => new Promise((done) => (resolve = done))) });
        const { result } = await renderPlan();

        act(() => {
            void result.current.select(rowTask(result, 'a1'));
            void result.current.select(rowTask(result, 'a1'));
        });
        await act(async () => resolve({ ok: true, task: eventTask(812, 'a1') }));

        expect(window.api.calendar.createEventTask).toHaveBeenCalledTimes(1);
    });

    it('does not start and says so when the event cannot become a task', async () => {
        mockApi({
            createEventTask: vi
                .fn()
                .mockResolvedValue({ ok: false, error: { code: 'network_error' } })
        });
        const { result, props } = await renderPlan();

        await act(async () => result.current.select(rowTask(result, 'a1')));

        expect(props.selectTask).not.toHaveBeenCalled();
        expect(props.addTask).not.toHaveBeenCalled();
        expect(props.notify).toHaveBeenCalledWith(
            "Couldn't start the timer. Try again.",
            'neutral'
        );
        expect(rowIds(result)).toEqual(['calendar:a1', 'calendar:b2']);
    });

    it('treats a rejected bridge call as a failure', async () => {
        mockApi({ createEventTask: vi.fn().mockRejectedValue(new Error('boom')) });
        const { result, props } = await renderPlan();

        await act(async () => result.current.select(rowTask(result, 'a1')));

        expect(props.selectTask).not.toHaveBeenCalled();
        expect(props.notify).toHaveBeenCalledWith(
            "Couldn't start the timer. Try again.",
            'neutral'
        );
    });

    it('reloads the calendar when it is no longer connected', async () => {
        mockApi({
            createEventTask: vi
                .fn()
                .mockResolvedValue({ ok: false, error: { code: 'not_connected' } })
        });
        const { result } = await renderPlan();

        await act(async () => result.current.select(rowTask(result, 'a1')));

        expect(window.api.calendar.listEvents).toHaveBeenCalledTimes(2);
    });

    it('drops the answer when the organization changed meanwhile', async () => {
        let resolve;
        mockApi({ createEventTask: vi.fn(() => new Promise((done) => (resolve = done))) });
        const { result, props, rerender } = await renderPlan();

        let selecting;
        act(() => {
            selecting = result.current.select(rowTask(result, 'a1'));
        });
        rerender({ ...props, organizationSlug: 'orbit' });
        await act(async () => {
            resolve({ ok: true, task: eventTask(812, 'a1') });
            await selecting;
        });

        expect(props.addTask).not.toHaveBeenCalled();
        expect(props.selectTask).not.toHaveBeenCalled();
        expect(props.notify).not.toHaveBeenCalled();
    });
});

describe('useCalendarPlan pin (DTT-178)', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        delete window.api;
    });

    it('turns the event into a task, then pins it', async () => {
        mockApi();
        const { result, props } = await renderPlan();

        await act(async () => result.current.togglePin(rowTask(result, 'a1')));

        expect(window.api.calendar.createEventTask).toHaveBeenCalledWith('acme', 'a1');
        expect(props.togglePin).toHaveBeenCalledWith(eventTask(812, 'a1'));
        expect(props.selectTask).not.toHaveBeenCalled();
    });

    it('pins the event at the drop position in Today', async () => {
        mockApi();
        const { result, props } = await renderPlan();
        const target = { taskId: 2, position: 'before' };

        await act(async () => result.current.pinAt('calendar:a1', target));

        expect(props.pinInToday).toHaveBeenCalledWith(812, target);
    });

    it('pins nothing and says so when the event cannot become a task', async () => {
        mockApi({
            createEventTask: vi.fn().mockResolvedValue({ ok: false, error: { code: 'not_found' } })
        });
        const { result, props } = await renderPlan();

        await act(async () => result.current.togglePin(rowTask(result, 'a1')));
        await act(async () =>
            result.current.pinAt('calendar:a1', { taskId: 2, position: 'after' })
        );

        expect(props.togglePin).not.toHaveBeenCalled();
        expect(props.pinInToday).not.toHaveBeenCalled();
        expect(props.notify).toHaveBeenCalledTimes(2);
        expect(props.notify).toHaveBeenCalledWith(
            "Couldn't update your plan. Try again.",
            'neutral'
        );
        expect(rowIds(result)).toEqual(['calendar:a1', 'calendar:b2']);
    });

    it('hides the row of an event whose task is pinned', async () => {
        mockApi();
        const { result } = await renderPlan({
            tasks: [eventTask(812, 'a1')],
            isPinned: (taskId) => taskId === 812
        });

        expect(rowIds(result)).toEqual(['calendar:b2']);
    });

    it('shows the row again once its untracked task is unpinned', async () => {
        mockApi();
        const { result, props, rerender } = await renderPlan({
            tasks: [eventTask(812, 'a1')],
            isPinned: (taskId) => taskId === 812
        });

        rerender({ ...props, isPinned: () => false });

        expect(rowIds(result)).toEqual(['calendar:a1', 'calendar:b2']);
    });
});

describe('useCalendarPlan search (DTT-178)', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
        mockApi();
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        delete window.api;
    });

    it('keeps only the events whose name matches, ignoring case', async () => {
        const { result } = await renderPlan({ searchTerm: 'STAND' });

        expect(rowIds(result)).toEqual(['calendar:a1']);
    });

    it('does not match an event by its Google Calendar label', async () => {
        const { result } = await renderPlan({ searchTerm: 'google' });

        expect(rowIds(result)).toEqual([]);
    });

    it('finds an event already tracked today', async () => {
        const { result } = await renderPlan({
            searchTerm: 'standup',
            tasks: [eventTask(812, 'a1')],
            dailyMs: { 812: 60_000 },
            trackedTaskId: 812
        });

        expect(rowIds(result)).toEqual(['calendar:a1']);
    });

    it('leaves out a pinned event, which Today already shows', async () => {
        const { result } = await renderPlan({
            searchTerm: 'standup',
            tasks: [eventTask(812, 'a1')],
            isPinned: (taskId) => taskId === 812
        });

        expect(rowIds(result)).toEqual([]);
    });
});
