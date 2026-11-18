import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RecentlyTimedSection from '@/renderer/components/sidebar/RecentlyTimedSection';
import SidebarSearch from '@/renderer/components/sidebar/SidebarSearch';
import TodaySection from '@/renderer/components/sidebar/TodaySection';
import { WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];
const NOW = new Date(2026, 9, 9, 14, 0);

function at(day, hours, minutes = 0) {
    return new Date(2026, 9, day, hours, minutes).toISOString();
}

const TASKS = [
    {
        id: 501,
        title: 'Notion sync spike',
        project: { id: 7, name: 'Chronos' },
        trackedSecondsToday: 0,
        lastTrackedAt: at(8, 17)
    },
    {
        id: 502,
        title: 'Design review sync',
        project: { id: 9, name: 'Automatic Digital' },
        trackedSecondsToday: 1080,
        lastTrackedAt: at(9, 12, 10)
    },
    {
        id: 503,
        title: 'QA pass on mobile app',
        project: { id: 11, name: 'E3' },
        trackedSecondsToday: 0,
        lastTrackedAt: at(7, 9)
    },
    {
        id: 504,
        title: 'Sprint retro notes',
        project: { id: 13, name: 'DevSquad' },
        trackedSecondsToday: 0,
        lastTrackedAt: null
    }
];

function mockApi({ tasks = TASKS, setPinned } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: {
            list: vi.fn().mockResolvedValue({ ok: true, tasks }),
            setPinned: setPinned ?? vi.fn().mockReturnValue(new Promise(() => {}))
        },
        tracking: {
            start: vi.fn().mockReturnValue(new Promise(() => {})),
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            onStateChanged: vi.fn(() => () => {})
        }
    };
}

async function renderSection() {
    const result = render(
        <WithTimerWorkspace>
            <SidebarSearch />
            <RecentlyTimedSection />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});
    await act(async () => {});

    return result;
}

function row(title) {
    return screen.getByRole('button', { name: new RegExp(`^${title}`) });
}

function rowTitles() {
    return screen
        .getAllByRole('button')
        .map((button) => button.getAttribute('title'))
        .filter(Boolean);
}

describe('RecentlyTimedSection', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        localStorage.clear();
        delete window.api;
    });

    it('heads the section with Recently timed', async () => {
        mockApi();
        await renderSection();

        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/^recently timed$/i);
    });

    it('lists only tracked tasks as a flat list, most recent first', async () => {
        mockApi();
        await renderSection();

        expect(rowTitles()).toEqual([
            'Design review sync · Automatic Digital',
            'Notion sync spike · Chronos',
            'QA pass on mobile app · E3'
        ]);
        expect(screen.queryByText('Sprint retro notes')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { expanded: false })).not.toBeInTheDocument();
    });

    it('shows each task with its own project beneath, even when names repeat', async () => {
        mockApi({
            tasks: [
                { ...TASKS[0], id: 601, title: 'Planning the Day', lastTrackedAt: at(9, 9) },
                {
                    ...TASKS[2],
                    id: 602,
                    title: 'Planning the Day',
                    lastTrackedAt: at(9, 8)
                }
            ]
        });
        await renderSection();

        const rows = screen.getAllByRole('button', { name: /^Planning the Day/ });

        expect(rows).toHaveLength(2);
        expect(within(rows[0]).getByText('Chronos')).toBeInTheDocument();
        expect(within(rows[1]).getByText('E3')).toBeInTheDocument();
    });

    it("shows today's tracked total for a task tracked today", async () => {
        mockApi();
        await renderSection();

        expect(within(row('Design review sync')).getByText('18m')).toBeInTheDocument();
        expect(within(row('Design review sync')).getByText('Today')).toBeInTheDocument();
    });

    it('shows <1m for a task tracked today for under a minute', async () => {
        mockApi({ tasks: [{ ...TASKS[1], trackedSecondsToday: 40 }] });
        await renderSection();

        expect(within(row('Design review sync')).getByText('<1m')).toBeInTheDocument();
    });

    it('shows only the day, no time, for a task last tracked on an earlier day', async () => {
        mockApi();
        await renderSection();

        const yesterday = within(row('Notion sync spike'));

        const earlier = within(row('QA pass on mobile app'));

        expect(yesterday.getByText('Yesterday')).toBeInTheDocument();
        expect(earlier.getByText('2 days ago')).toBeInTheDocument();
        expect(yesterday.queryByText(/\d+m|<1m|—/)).not.toBeInTheDocument();
        expect(earlier.queryByText(/\d+m|<1m|—/)).not.toBeInTheDocument();
    });

    it('keeps the total of a task after tracking moves to another task', async () => {
        const other = {
            id: 505,
            title: 'Other task',
            project: { id: 7, name: 'Chronos' },
            trackedSecondsToday: 0,
            lastTrackedAt: at(9, 13)
        };
        const snapshot = (task) => ({
            sessionId: `session-${task.id}`,
            organizationSlug: 'acme',
            task: { id: task.id, title: task.title, projectName: task.project.name },
            status: 'paused',
            startedAt: at(9, 9),
            durationMs: 600_000,
            runningSince: null,
            syncState: 'pending',
            dailyBaselineMs: 0
        });
        let notify = () => {};

        mockApi({ tasks: [{ ...TASKS[1], trackedSecondsToday: 0 }, other] });
        window.api.tracking.getState = vi
            .fn()
            .mockResolvedValue({ ok: true, tracking: snapshot(TASKS[1]) });
        window.api.tracking.onStateChanged = vi.fn((callback) => {
            notify = callback;

            return () => {};
        });
        await renderSection();

        expect(within(row('Design review sync')).getByText('10m')).toBeInTheDocument();

        await act(async () => notify(snapshot(other)));

        expect(within(row('Design review sync')).getByText('10m')).toBeInTheDocument();
    });

    it('keeps the total of a stopped task after the app is reloaded', async () => {
        const snapshot = {
            sessionId: 'session-502',
            organizationSlug: 'acme',
            task: { id: 502, title: 'Design review sync', projectName: 'Automatic Digital' },
            status: 'paused',
            startedAt: at(9, 9),
            durationMs: 600_000,
            runningSince: null,
            syncState: 'pending',
            dailyBaselineMs: 0
        };
        let notify = () => {};

        mockApi({ tasks: [{ ...TASKS[1], trackedSecondsToday: 0 }] });
        window.api.tracking.getState = vi.fn().mockResolvedValue({ ok: true, tracking: snapshot });
        window.api.tracking.onStateChanged = vi.fn((callback) => {
            notify = callback;

            return () => {};
        });
        const first = await renderSection();

        await act(async () => notify(null));

        expect(within(row('Design review sync')).getByText('10m')).toBeInTheDocument();

        first.unmount();
        mockApi({ tasks: [{ ...TASKS[1], trackedSecondsToday: 0 }] });
        await renderSection();

        expect(within(row('Design review sync')).getByText('10m')).toBeInTheDocument();
    });

    it('marks the picked task as selected', async () => {
        mockApi();
        await renderSection();

        fireEvent.click(row('Notion sync spike'));

        expect(row('Notion sync spike')).toHaveAttribute('aria-pressed', 'true');
    });

    it('caps the list at a small fixed number of entries', async () => {
        const many = Array.from({ length: 8 }, (_, index) => ({
            id: index + 1,
            title: `Task ${index + 1}`,
            project: { id: 1, name: 'Mobile App' },
            trackedSecondsToday: 0,
            lastTrackedAt: at(9, index + 1)
        }));
        mockApi({ tasks: many });

        await renderSection();

        expect(screen.getAllByRole('button', { name: /^Task \d/ })).toHaveLength(5);
    });

    it('steps aside while the member is searching', async () => {
        mockApi();
        await renderSection();

        fireEvent.change(screen.getByPlaceholderText('Search projects & tasks'), {
            target: { value: 'sync' }
        });

        expect(screen.queryByRole('heading', { name: /recently timed/i })).not.toBeInTheDocument();
    });

    it('renders nothing when no task has ever been tracked', async () => {
        mockApi({ tasks: TASKS.map((task) => ({ ...task, lastTrackedAt: null })) });
        await renderSection();

        expect(screen.queryByRole('heading', { name: /recently timed/i })).not.toBeInTheDocument();
    });

    describe('with pinned tasks (DTT-165)', () => {
        it('leaves out pinned tasks', async () => {
            mockApi({ tasks: TASKS.map((task) => ({ ...task, pinnedToday: task.id === 502 })) });
            await renderSection();

            expect(rowTitles()).toEqual([
                'Notion sync spike · Chronos',
                'QA pass on mobile app · E3'
            ]);
        });

        it('applies the limit of five after leaving pinned tasks out', async () => {
            const tasks = [1, 2, 3, 4, 5, 6].map((n) => ({
                id: 600 + n,
                title: `Recent ${n}`,
                project: { id: 7, name: 'Chronos' },
                trackedSecondsToday: 0,
                lastTrackedAt: at(9, 6 + n),
                pinnedToday: n === 6
            }));
            mockApi({ tasks });
            await renderSection();

            expect(rowTitles()).toEqual([
                'Recent 5 · Chronos',
                'Recent 4 · Chronos',
                'Recent 3 · Chronos',
                'Recent 2 · Chronos',
                'Recent 1 · Chronos'
            ]);
        });

        it('moves a task out when it is pinned from its row', async () => {
            mockApi();
            await renderSection();

            fireEvent.click(
                screen.getByRole('button', { name: 'Pin to today: Notion sync spike' })
            );

            expect(window.api.tasks.setPinned).toHaveBeenCalledWith('acme', 501, true);
            expect(
                screen.queryByRole('button', { name: /^Notion sync spike/ })
            ).not.toBeInTheDocument();
        });

        it('brings a tracked task back in its recency place once unpinned from Today', async () => {
            mockApi({ tasks: TASKS.map((task) => ({ ...task, pinnedToday: task.id === 502 })) });
            render(
                <WithTimerWorkspace>
                    <TodaySection />
                    <RecentlyTimedSection />
                </WithTimerWorkspace>
            );
            await act(async () => {});
            await act(async () => {});
            await act(async () => {});

            fireEvent.click(screen.getByRole('button', { name: 'Unpin Design review sync' }));

            expect(rowTitles()).toEqual([
                'Design review sync · Automatic Digital',
                'Notion sync spike · Chronos',
                'QA pass on mobile app · E3'
            ]);
            expect(window.api.tasks.setPinned).toHaveBeenCalledWith('acme', 502, false);
        });
    });
});
