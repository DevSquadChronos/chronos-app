import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarSection from '@/renderer/components/sidebar/CalendarSection';
import SidebarSearch from '@/renderer/components/sidebar/SidebarSearch';
import { WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];
const NOW = new Date(2026, 10, 6, 14, 0);

function at(day, hours, minutes = 0) {
    return new Date(2026, 10, day, hours, minutes).toISOString();
}

const EVENTS = [
    { id: 'a1', name: 'Sprint planning', startsAt: at(6, 15, 30), endsAt: at(6, 16, 30) },
    { id: 'b2', name: 'Client check-in', startsAt: at(7, 9, 5), endsAt: at(7, 9, 35) }
];

const TASKS = [
    {
        id: 501,
        title: 'Offline sync',
        jiraKey: null,
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0,
        lastTrackedAt: null,
        pinnedToday: false,
        calendarEventId: null
    }
];

function mockApi({ calendar = { ok: true, connected: true, events: EVENTS }, tasks = TASKS } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: {
            list: vi.fn().mockResolvedValue({ ok: true, tasks }),
            setPinned: vi.fn().mockReturnValue(new Promise(() => {}))
        },
        tracking: {
            start: vi.fn().mockReturnValue(new Promise(() => {})),
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            onStateChanged: vi.fn(() => () => {})
        },
        calendar: {
            listEvents: vi.fn().mockResolvedValue(calendar),
            createEventTask: vi.fn().mockReturnValue(new Promise(() => {}))
        },
        webApp: { openIntegrations: vi.fn().mockResolvedValue({ ok: true }) }
    };
}

async function renderSection() {
    const result = render(
        <WithTimerWorkspace>
            <SidebarSearch />
            <CalendarSection />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});
    await act(async () => {});

    return result;
}

function search(term) {
    fireEvent.change(screen.getByPlaceholderText('Search projects & tasks'), {
        target: { value: term }
    });
}

function heading() {
    return screen.queryByRole('heading', { level: 2 });
}

describe('CalendarSection (DTT-178)', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        delete window.api;
    });

    it('heads the section with Calendar, labeled Google Calendar', async () => {
        mockApi();
        await renderSection();

        expect(heading()).toHaveTextContent(/^calendar\s*google calendar$/i);
    });

    it('lists each event with its name, Google Calendar, time range and day', async () => {
        mockApi();
        await renderSection();

        const planning = screen.getByTitle('Sprint planning · Google Calendar');
        expect(within(planning).getByText('Sprint planning')).toBeInTheDocument();
        expect(within(planning).getByText('Google Calendar')).toBeInTheDocument();
        expect(within(planning).getByText('15:30 – 16:30')).toBeInTheDocument();
        expect(within(planning).getByText('Today')).toBeInTheDocument();

        const checkIn = screen.getByTitle('Client check-in · Google Calendar');
        expect(within(checkIn).getByText('9:05 – 9:35')).toBeInTheDocument();
        expect(within(checkIn).getByText('Tomorrow')).toBeInTheDocument();
    });

    it('keeps the order Chronos sent, today before tomorrow', async () => {
        mockApi();
        await renderSection();

        const titles = screen
            .getAllByRole('button')
            .map((button) => button.getAttribute('title'))
            .filter(Boolean);

        expect(titles).toEqual([
            'Sprint planning · Google Calendar',
            'Client check-in · Google Calendar'
        ]);
    });

    it('says the events are already pinned or timed when none is left to list', async () => {
        const eventTask = (id, calendarEventId, overrides) => ({
            ...TASKS[0],
            id,
            title: `Event task ${id}`,
            project: { id: 57, name: 'Google Calendar' },
            calendarEventId,
            ...overrides
        });
        mockApi({
            tasks: [
                ...TASKS,
                eventTask(812, 'a1', { pinnedToday: true }),
                eventTask(813, 'b2', { trackedSecondsToday: 600 })
            ]
        });
        await renderSection();

        expect(screen.getByText('All caught up')).toBeInTheDocument();
        expect(
            screen.getByText('Your events for today and tomorrow are already pinned or timed.')
        ).toBeInTheDocument();
        expect(screen.queryByText('No upcoming events')).not.toBeInTheDocument();
    });

    it('says there are no upcoming events when the calendar is empty', async () => {
        mockApi({ calendar: { ok: true, connected: true, events: [] } });
        await renderSection();

        expect(heading()).toBeInTheDocument();
        expect(screen.getByText('No upcoming events')).toBeInTheDocument();
        expect(
            screen.getByText(
                'Events from your Google Calendar for today and tomorrow show up here.'
            )
        ).toBeInTheDocument();
    });

    it('asks to connect Google Calendar and opens the Integrations page', async () => {
        mockApi({ calendar: { ok: true, connected: false, events: [] } });
        await renderSection();

        expect(screen.getByText('Connect Google Calendar')).toBeInTheDocument();
        expect(
            screen.getByText('Link your Google Calendar in Chronos to start meetings from here.')
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Connect' }));

        expect(window.api.webApp.openIntegrations).toHaveBeenCalledWith('acme');
    });

    it('says the calendar could not be loaded when nothing was loaded yet', async () => {
        mockApi({ calendar: { ok: false, error: { code: 'network_error' } } });
        await renderSection();

        expect(screen.getByText("Couldn't load your calendar")).toBeInTheDocument();
        expect(screen.getByText("We'll try again shortly.")).toBeInTheDocument();
    });

    it('pins an event from its pin button', async () => {
        mockApi();
        await renderSection();

        await act(async () =>
            fireEvent.click(screen.getByRole('button', { name: 'Pin to today: Sprint planning' }))
        );

        expect(window.api.calendar.createEventTask).toHaveBeenCalledWith('acme', 'a1');
    });

    it('lets each event row be dragged into Today', async () => {
        mockApi();
        await renderSection();

        const row = screen.getByTitle('Sprint planning · Google Calendar').closest('[data-row-id]');

        expect(row).toHaveAttribute('data-row-id', 'calendar:a1');
        expect(row).toHaveAttribute('draggable', 'true');
    });

    it('hides the section while a search matches no event', async () => {
        mockApi();
        await renderSection();

        search('zzz');

        expect(heading()).not.toBeInTheDocument();
    });

    it('shows only the events matching the search', async () => {
        mockApi();
        await renderSection();

        search('sprint');

        expect(heading()).toBeInTheDocument();
        expect(screen.getByTitle('Sprint planning · Google Calendar')).toBeInTheDocument();
        expect(screen.queryByTitle('Client check-in · Google Calendar')).not.toBeInTheDocument();
    });

    it.each([
        ['not connected', { ok: true, connected: false, events: [] }],
        ['failing', { ok: false, error: { code: 'network_error' } }]
    ])('hides the section while searching when the calendar is %s', async (_label, calendar) => {
        mockApi({ calendar });
        await renderSection();

        search('sprint');

        expect(heading()).not.toBeInTheDocument();
    });
});
