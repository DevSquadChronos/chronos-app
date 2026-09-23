import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import Sidebar from '@/components/sidebar/Sidebar';
import { LOAD_STATUS } from '@/lib/status';

function setViewportWidth(width) {
    Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: width
    });
}

function renderSidebar(props = {}) {
    return render(
        <Sidebar
            organizations={[]}
            activeOrganizationId={null}
            onSelectOrganization={() => {}}
            tasks={[]}
            tasksStatus={LOAD_STATUS.READY}
            tasksError={null}
            projects={[]}
            search=""
            searchTerm=""
            onSearchChange={() => {}}
            autoExpandProjectId={null}
            selectedTaskId={null}
            trackedTaskId={null}
            dailyMs={{}}
            onSelectTask={() => {}}
            onRetry={() => {}}
            email="jane.doe@example.com"
            name="Jane Doe"
            onToggleDark={() => {}}
            onSignedOut={() => {}}
            {...props}
        />
    );
}

describe('Sidebar', () => {
    afterEach(() => {
        cleanup();
        setViewportWidth(1280);
    });

    it('renders expanded in-flow (not floating) on a wide viewport', () => {
        setViewportWidth(1280);
        renderSidebar();

        const expandedAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');
        expect(expandedAside).toBeInTheDocument();
        expect(expandedAside).not.toHaveClass('absolute');
        expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toBeInTheDocument();
    });

    it('starts collapsed on a narrow viewport', () => {
        setViewportWidth(600);
        renderSidebar();

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
    });

    it('peeks the full sidebar on hover while collapsed, then closes on mouse leave', () => {
        setViewportWidth(600);
        renderSidebar();

        fireEvent.mouseEnter(screen.getByRole('button', { name: 'Search projects and tasks' }));
        expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();

        fireEvent.mouseLeave(
            screen.getByPlaceholderText('Search projects & tasks').closest('aside')
        );
        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('closes the peek overlay by clicking the backdrop', () => {
        setViewportWidth(600);
        renderSidebar();

        fireEvent.mouseEnter(screen.getByRole('button', { name: 'Search projects and tasks' }));
        const overlayAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');

        fireEvent.click(overlayAside.previousSibling);
        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('hides the header toggle on a narrow viewport, even while peeking', () => {
        setViewportWidth(600);
        renderSidebar();

        fireEvent.mouseEnter(screen.getByRole('button', { name: 'Search projects and tasks' }));
        const overlayAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');

        expect(
            within(overlayAside).queryByRole('button', { name: /expand sidebar|collapse sidebar/i })
        ).not.toBeInTheDocument();
    });

    it('opens the profile menu from the collapsed rail without the peek overlay stealing the click', () => {
        setViewportWidth(600);
        renderSidebar();

        fireEvent.keyDown(screen.getByRole('button', { name: 'Jane Doe account menu' }), {
            key: 'ArrowDown'
        });

        expect(screen.getByRole('menuitem', { name: /log out/i })).toBeInTheDocument();
    });

    it('keeps the peek overlay open while its profile menu is open, closing once the menu closes', () => {
        setViewportWidth(600);
        renderSidebar();

        fireEvent.mouseEnter(screen.getByRole('button', { name: 'Search projects and tasks' }));

        const overlayAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');
        const profileTrigger = within(overlayAside).getByRole('button', { name: /Jane Doe/ });

        fireEvent.keyDown(profileTrigger, { key: 'ArrowDown' });
        expect(screen.getByRole('menuitem', { name: /log out/i })).toBeInTheDocument();

        fireEvent.mouseLeave(overlayAside);
        expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();

        fireEvent.keyDown(profileTrigger, { key: 'Escape' });
        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('peeks the sidebar via an imperative toggle call on a narrow viewport, toggling back off', () => {
        setViewportWidth(600);
        const ref = createRef();
        renderSidebar({ ref });

        act(() => ref.current.toggle());
        expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();

        act(() => ref.current.toggle());
        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('opens the profile menu imperatively on a wide viewport', () => {
        setViewportWidth(1280);
        const ref = createRef();
        renderSidebar({ ref });

        act(() => ref.current.openProfileMenu());

        expect(screen.getByRole('menuitem', { name: /log out/i })).toBeInTheDocument();
    });

    it('opens the profile menu imperatively from the collapsed rail on a narrow viewport', () => {
        setViewportWidth(600);
        const ref = createRef();
        renderSidebar({ ref });

        act(() => ref.current.openProfileMenu());

        expect(screen.getByRole('menuitem', { name: /log out/i })).toBeInTheDocument();
    });

    it('expands the collapsed rail and focuses search via an imperative focusSearch call', () => {
        setViewportWidth(1280);
        const ref = createRef();
        const searchInputRef = createRef();
        renderSidebar({ ref, searchInputRef });

        fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();

        act(() => ref.current.focusSearch());

        expect(screen.getByPlaceholderText('Search projects & tasks')).toHaveFocus();
    });

    it('expands the rail and focuses search via focusSearch on a narrow viewport', () => {
        setViewportWidth(600);
        const ref = createRef();
        const searchInputRef = createRef();
        renderSidebar({ ref, searchInputRef });

        act(() => ref.current.focusSearch());

        expect(screen.getByPlaceholderText('Search projects & tasks')).toHaveFocus();
    });

    it('closes the search overlay opened by focusSearch via the backdrop, on a narrow viewport', () => {
        setViewportWidth(600);
        const ref = createRef();
        const searchInputRef = createRef();
        renderSidebar({ ref, searchInputRef });

        act(() => ref.current.focusSearch());
        const overlayAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');

        fireEvent.click(overlayAside.previousSibling);

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('closes the search overlay opened by focusSearch via the toggle shortcut, on a narrow viewport', () => {
        setViewportWidth(600);
        const ref = createRef();
        const searchInputRef = createRef();
        renderSidebar({ ref, searchInputRef });

        act(() => ref.current.focusSearch());
        expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();

        act(() => ref.current.toggle());

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('focuses search immediately via focusSearch when already expanded', () => {
        setViewportWidth(1280);
        const ref = createRef();
        const searchInputRef = createRef();
        renderSidebar({ ref, searchInputRef });

        act(() => ref.current.focusSearch());

        expect(screen.getByPlaceholderText('Search projects & tasks')).toHaveFocus();
    });

    it('collapses to a rail when the header toggle is clicked', () => {
        setViewportWidth(1280);
        renderSidebar();

        fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
    });

    it('collapses immediately on a wide viewport, with no stale overlay left over from an earlier peek', () => {
        vi.useFakeTimers();
        try {
            setViewportWidth(1280);
            renderSidebar();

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

    it('ignores a stray hover landing right where the header button used to be, right after collapsing', () => {
        vi.useFakeTimers();
        try {
            setViewportWidth(1280);
            renderSidebar();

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

    it('expands from the rail when the search icon is clicked, floating like the peek overlay', () => {
        setViewportWidth(600);
        renderSidebar();

        fireEvent.click(screen.getByRole('button', { name: 'Search projects and tasks' }));

        const expandedAside = screen
            .getByPlaceholderText('Search projects & tasks')
            .closest('aside');
        expect(expandedAside).toBeInTheDocument();
        expect(expandedAside).toHaveClass('absolute');
    });

    it('re-collapses to the rail once the viewport is resized, after a manual expand while narrow', () => {
        setViewportWidth(600);
        renderSidebar();

        fireEvent.click(screen.getByRole('button', { name: 'Search projects and tasks' }));
        expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();

        setViewportWidth(1600);
        fireEvent(window, new Event('resize'));
        setViewportWidth(600);
        fireEvent(window, new Event('resize'));

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
    });

    it('keeps a manual collapse even after the viewport grows again', () => {
        setViewportWidth(1280);
        renderSidebar();

        fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));

        setViewportWidth(1600);
        fireEvent(window, new Event('resize'));

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();
    });

    it('auto-expands again on resize when the member never collapsed it manually', () => {
        setViewportWidth(600);
        renderSidebar();

        expect(screen.queryByPlaceholderText('Search projects & tasks')).not.toBeInTheDocument();

        setViewportWidth(1280);
        fireEvent(window, new Event('resize'));

        expect(screen.getByPlaceholderText('Search projects & tasks')).toBeInTheDocument();
    });

    it('auto-collapses on resize after expanding via the toggle shortcut on a wide viewport', () => {
        setViewportWidth(1280);
        const ref = createRef();
        renderSidebar({ ref });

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

    it('closes the mobile peek overlay on resize to a wide viewport', () => {
        setViewportWidth(600);
        const ref = createRef();
        renderSidebar({ ref });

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

    it('shows the profile avatar only, without name or email, while collapsed', () => {
        setViewportWidth(600);
        renderSidebar();

        expect(screen.getByRole('button', { name: 'Jane Doe account menu' })).toBeInTheDocument();
        expect(screen.queryByText('jane.doe@example.com')).not.toBeInTheDocument();
    });
});
