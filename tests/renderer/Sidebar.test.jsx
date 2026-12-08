import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Sidebar from '@/renderer/components/sidebar/Sidebar';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { WithAuth, WithColorScheme, WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];
const TASKS = [
    {
        id: 501,
        title: 'Offline sync',
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0
    }
];

function setViewportWidth(width) {
    Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: width
    });
}

function mockApi({ name = 'Jane Doe', email = 'jane.doe@example.com', avatar } = {}) {
    window.api = {
        auth: {
            getSession: vi.fn().mockResolvedValue({ signedIn: true, name, email, avatar }),
            onSessionInvalidated: vi.fn(() => () => {}),
            onSignedOut: vi.fn(() => () => {})
        },
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: { list: vi.fn().mockResolvedValue({ ok: true, tasks: TASKS }) },
        calendar: {
            listEvents: vi.fn().mockResolvedValue({ ok: true, connected: true, events: [] })
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            onStateChanged: vi.fn(() => () => {})
        }
    };
}

async function renderSidebar({ ref } = {}) {
    const result = render(
        <WithAuth>
            <WithColorScheme>
                <WithTimerWorkspace>
                    <Sidebar ref={ref} />
                </WithTimerWorkspace>
            </WithColorScheme>
        </WithAuth>
    );

    await act(async () => {});
    await act(async () => {});

    return result;
}

describe('Sidebar', () => {
    beforeEach(() => mockApi());

    afterEach(() => {
        cleanup();
        setViewportWidth(1280);
        delete window.api;
    });

    it('renders expanded in-flow (not floating) on a wide viewport', async () => {
        setViewportWidth(1280);
        await renderSidebar();

        const expandedAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');
        expect(expandedAside).toBeInTheDocument();
        expect(expandedAside).not.toHaveClass('absolute');
        expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toBeInTheDocument();
    });

    it('orders the expanded sidebar as search, Today, Recently timed, Projects, then Calendar', async () => {
        setViewportWidth(1280);
        window.api.tasks.list.mockResolvedValue({
            ok: true,
            tasks: [{ ...TASKS[0], lastTrackedAt: '2026-09-22T09:00:00.000Z' }]
        });
        await renderSidebar();

        const search = screen.getByPlaceholderText('Search projects & tasks');
        const headings = screen
            .getAllByRole('heading', { level: 2 })
            .map((heading) => heading.textContent.toLowerCase());

        expect(headings).toEqual([
            'today',
            'recently timed',
            'projects· 1',
            'calendargoogle calendar'
        ]);
        expect(
            search.compareDocumentPosition(screen.getByRole('heading', { name: /today/i })) &
                Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
    });

    it('shows a matching calendar event instead of No tasks found (DTT-178)', async () => {
        setViewportWidth(1280);
        window.api.calendar.listEvents.mockResolvedValue({
            ok: true,
            connected: true,
            events: [
                {
                    id: 'a1',
                    name: 'Sprint planning',
                    startsAt: '2026-11-06T15:30:00.000Z',
                    endsAt: '2026-11-06T16:30:00.000Z'
                }
            ]
        });
        await renderSidebar();

        fireEvent.change(screen.getByPlaceholderText('Search projects & tasks'), {
            target: { value: 'sprint' }
        });

        expect(screen.getByTitle('Sprint planning · Google Calendar')).toBeInTheDocument();
        expect(screen.queryByText('No tasks found')).not.toBeInTheDocument();
    });

    it('gives the row animations the wrapper holding all three sections (DTT-165)', async () => {
        setViewportWidth(1280);
        let flipRef;

        function FlipRefProbe() {
            flipRef = useTimerWorkspace().todayPlan.flipRef;

            return null;
        }

        render(
            <WithAuth>
                <WithColorScheme>
                    <WithTimerWorkspace>
                        <Sidebar />
                        <FlipRefProbe />
                    </WithTimerWorkspace>
                </WithColorScheme>
            </WithAuth>
        );
        await act(async () => {});
        await act(async () => {});

        expect(flipRef.current).toContainElement(screen.getByRole('heading', { name: /today/i }));
        expect(flipRef.current).toContainElement(
            screen.getByRole('heading', { name: /projects/i })
        );
    });

    it('mounts a single New task window, even with the peek overlay open (DTT-167)', async () => {
        setViewportWidth(600);
        window.api.projects = { list: vi.fn().mockResolvedValue({ ok: true, projects: [] }) };
        await renderSidebar();

        fireEvent.mouseEnter(screen.getByRole('button', { name: 'Search projects and tasks' }));
        await act(async () => fireEvent.click(screen.getByRole('button', { name: /new task/i })));

        expect(screen.getAllByRole('dialog', { name: 'New task' })).toHaveLength(1);
    });

    it('starts collapsed on a narrow viewport', async () => {
        setViewportWidth(600);
        await renderSidebar();

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
    });

    it('peeks the full sidebar on hover while collapsed, then closes on mouse leave', async () => {
        setViewportWidth(600);
        await renderSidebar();

        fireEvent.mouseEnter(screen.getByRole('button', { name: 'Search projects and tasks' }));
        expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();

        fireEvent.mouseLeave(
            screen.getByPlaceholderText('Search projects & tasks').closest('aside')
        );
        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('closes the peek overlay by clicking the backdrop', async () => {
        setViewportWidth(600);
        await renderSidebar();

        fireEvent.mouseEnter(screen.getByRole('button', { name: 'Search projects and tasks' }));
        const overlayAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');

        fireEvent.click(overlayAside.previousSibling);
        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('hides the header toggle on a narrow viewport, even while peeking', async () => {
        setViewportWidth(600);
        await renderSidebar();

        fireEvent.mouseEnter(screen.getByRole('button', { name: 'Search projects and tasks' }));
        const overlayAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');

        expect(
            within(overlayAside).queryByRole('button', { name: /expand sidebar|collapse sidebar/i })
        ).not.toBeInTheDocument();
    });

    it('opens the profile menu from the collapsed rail without the peek overlay stealing the click', async () => {
        setViewportWidth(600);
        await renderSidebar();

        fireEvent.keyDown(screen.getByRole('button', { name: 'Jane Doe account menu' }), {
            key: 'ArrowDown'
        });

        expect(screen.getByRole('menuitem', { name: /sign out/i })).toBeInTheDocument();
    });

    it('keeps the peek overlay open while its profile menu is open, closing once the menu closes', async () => {
        setViewportWidth(600);
        await renderSidebar();

        fireEvent.mouseEnter(screen.getByRole('button', { name: 'Search projects and tasks' }));

        const overlayAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');
        const profileTrigger = within(overlayAside).getByRole('button', { name: /Jane Doe/ });

        fireEvent.keyDown(profileTrigger, { key: 'ArrowDown' });
        expect(screen.getByRole('menuitem', { name: /sign out/i })).toBeInTheDocument();

        fireEvent.mouseLeave(overlayAside);
        expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();

        fireEvent.keyDown(profileTrigger, { key: 'Escape' });
        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('peeks the sidebar via an imperative toggle call on a narrow viewport, toggling back off', async () => {
        setViewportWidth(600);
        const ref = createRef();
        await renderSidebar({ ref });

        act(() => ref.current.toggle());
        expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();

        act(() => ref.current.toggle());
        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('opens the profile menu imperatively on a wide viewport', async () => {
        setViewportWidth(1280);
        const ref = createRef();
        await renderSidebar({ ref });

        act(() => ref.current.openProfileMenu());

        expect(screen.getByRole('menuitem', { name: /sign out/i })).toBeInTheDocument();
    });

    it('opens the profile menu imperatively from the collapsed rail on a narrow viewport', async () => {
        setViewportWidth(600);
        const ref = createRef();
        await renderSidebar({ ref });

        act(() => ref.current.openProfileMenu());

        expect(screen.getByRole('menuitem', { name: /sign out/i })).toBeInTheDocument();
    });

    it('expands the collapsed rail and focuses search via an imperative focusSearch call', async () => {
        setViewportWidth(1280);
        const ref = createRef();
        await renderSidebar({ ref });

        fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();

        act(() => ref.current.focusSearch());

        expect(screen.getByPlaceholderText('Search projects & tasks')).toHaveFocus();
    });

    it('expands the rail and focuses search via focusSearch on a narrow viewport', async () => {
        setViewportWidth(600);
        const ref = createRef();
        await renderSidebar({ ref });

        act(() => ref.current.focusSearch());

        expect(screen.getByPlaceholderText('Search projects & tasks')).toHaveFocus();
    });

    it('closes the search overlay opened by focusSearch via the backdrop, on a narrow viewport', async () => {
        setViewportWidth(600);
        const ref = createRef();
        await renderSidebar({ ref });

        act(() => ref.current.focusSearch());
        const overlayAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');

        fireEvent.click(overlayAside.previousSibling);

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('closes the search overlay opened by focusSearch via the toggle shortcut, on a narrow viewport', async () => {
        setViewportWidth(600);
        const ref = createRef();
        await renderSidebar({ ref });

        act(() => ref.current.focusSearch());
        expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();

        act(() => ref.current.toggle());

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('focuses search immediately via focusSearch when already expanded', async () => {
        setViewportWidth(1280);
        const ref = createRef();
        await renderSidebar({ ref });

        act(() => ref.current.focusSearch());

        expect(screen.getByPlaceholderText('Search projects & tasks')).toHaveFocus();
    });

    it('collapses to a rail when the header toggle is clicked', async () => {
        setViewportWidth(1280);
        await renderSidebar();

        fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
    });

    it('collapses immediately on a wide viewport, with no stale overlay left over from an earlier peek', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

        try {
            setViewportWidth(1280);
            await renderSidebar();

            fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
            vi.advanceTimersByTime(500);
            fireEvent.mouseEnter(screen.getByRole('button', { name: 'Search projects and tasks' }));

            const overlayAside = screen
                .getByPlaceholderText('Search projects & tasks')
                .closest('aside');
            fireEvent.click(within(overlayAside).getByRole('button', { name: 'Expand sidebar' }));

            expect(screen.getAllByPlaceholderText('Search projects & tasks')).toHaveLength(1);

            vi.advanceTimersByTime(500);
            fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));

            expect(
                screen.queryByPlaceholderText('Search projects & tasks')
            ).not.toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('ignores a stray hover landing right where the header button used to be, right after collapsing', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

        try {
            setViewportWidth(1280);
            await renderSidebar();

            fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
            fireEvent.mouseEnter(screen.getByRole('button', { name: 'Search projects and tasks' }));

            expect(
                screen.queryByPlaceholderText('Search projects & tasks')
            ).not.toBeInTheDocument();

            vi.advanceTimersByTime(500);
            fireEvent.mouseEnter(screen.getByRole('button', { name: 'Search projects and tasks' }));

            expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('expands from the rail when the search icon is clicked, floating like the peek overlay', async () => {
        setViewportWidth(600);
        await renderSidebar();

        fireEvent.click(screen.getByRole('button', { name: 'Search projects and tasks' }));

        const expandedAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');
        expect(expandedAside).toBeInTheDocument();
        expect(expandedAside).toHaveClass('absolute');
    });

    it('re-collapses to the rail once the viewport is resized, after a manual expand while narrow', async () => {
        setViewportWidth(600);
        await renderSidebar();

        fireEvent.click(screen.getByRole('button', { name: 'Search projects and tasks' }));
        expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();

        setViewportWidth(1600);
        fireEvent(window, new Event('resize'));
        setViewportWidth(600);
        fireEvent(window, new Event('resize'));

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
    });

    it('keeps a manual collapse even after the viewport grows again', async () => {
        setViewportWidth(1280);
        await renderSidebar();

        fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));

        setViewportWidth(1600);
        fireEvent(window, new Event('resize'));

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('auto-expands again on resize when the member never collapsed it manually', async () => {
        setViewportWidth(600);
        await renderSidebar();

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();

        setViewportWidth(1280);
        fireEvent(window, new Event('resize'));

        expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();
    });

    it('auto-collapses on resize after expanding via the toggle shortcut on a wide viewport', async () => {
        setViewportWidth(1280);
        const ref = createRef();
        await renderSidebar({ ref });

        act(() => ref.current.toggle());
        act(() => ref.current.toggle());
        expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();

        setViewportWidth(600);
        fireEvent(window, new Event('resize'));

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Search projects and tasks' })
        ).toBeInTheDocument();
    });

    it('closes the mobile peek overlay on resize to a wide viewport', async () => {
        setViewportWidth(600);
        const ref = createRef();
        await renderSidebar({ ref });

        act(() => ref.current.toggle());
        const overlayAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');
        expect(overlayAside).toHaveClass('absolute');

        setViewportWidth(1280);
        fireEvent(window, new Event('resize'));

        const expandedAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');
        expect(expandedAside).not.toHaveClass('absolute');
        expect(screen.queryAllByPlaceholderText('Search projects & tasks')).toHaveLength(1);
    });

    it('shows the profile avatar only, without name or email, while collapsed', async () => {
        setViewportWidth(600);
        await renderSidebar();

        expect(screen.getByRole('button', { name: 'Jane Doe account menu' })).toBeInTheDocument();
        expect(screen.queryByText('jane.doe@example.com')).not.toBeInTheDocument();
    });
});
