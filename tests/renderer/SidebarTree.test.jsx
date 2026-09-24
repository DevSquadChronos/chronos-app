import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import SidebarTree from '@/components/sidebar/SidebarTree';

const PROJECTS = [
    {
        id: 7,
        name: 'Mobile App',
        tasks: [
            { id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } },
            { id: 502, title: 'Push notifications', project: { id: 7, name: 'Mobile App' } }
        ]
    },
    {
        id: 9,
        name: 'Atlas Redesign',
        tasks: [{ id: 503, title: 'Dark mode audit', project: { id: 9, name: 'Atlas Redesign' } }]
    }
];

function renderTree(props = {}) {
    return render(
        <SidebarTree
            status="ready"
            projects={PROJECTS}
            searchTerm=""
            autoExpandProjectId={null}
            selectedTaskId={null}
            trackedTaskId={null}
            dailyMs={{}}
            onSelectTask={() => {}}
            onRetry={() => {}}
            {...props}
        />
    );
}

describe('SidebarTree', () => {
    afterEach(cleanup);

    it('lists every project, all collapsed by default', () => {
        renderTree();

        expect(screen.getByRole('button', { name: /Mobile App/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Atlas Redesign/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    it('heads the project list with a section label', () => {
        renderTree();

        expect(screen.getByText(/^projects$/i)).toBeInTheDocument();
    });

    it('hides the section label when there is nothing to list', () => {
        renderTree({ status: 'empty', projects: [] });

        expect(screen.queryByText(/^projects$/i)).not.toBeInTheDocument();
    });

    it('expands a project in place when its row is clicked', () => {
        renderTree();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
    });

    it('collapses the previously expanded project when a different one is toggled open', () => {
        renderTree();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));
        fireEvent.click(screen.getByRole('button', { name: /Atlas Redesign/ }));

        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
    });

    it('collapses a project again on a second click', () => {
        renderTree();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));
        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    it('auto-expands the project holding the current selection', () => {
        renderTree({ autoExpandProjectId: 9, selectedTaskId: 503 });

        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
    });

    it('collapses a manually expanded project once auto-expand moves to another one', () => {
        const { rerender } = renderTree({ autoExpandProjectId: 7 });

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();

        rerender(
            <SidebarTree
                status="ready"
                projects={PROJECTS}
                searchTerm=""
                autoExpandProjectId={9}
                selectedTaskId={503}
                trackedTaskId={null}
                dailyMs={{}}
                onSelectTask={() => {}}
                onRetry={() => {}}
            />
        );

        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
    });

    it('reports the picked task', () => {
        const onSelectTask = vi.fn();
        renderTree({ onSelectTask });

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Offline sync' }));

        expect(onSelectTask).toHaveBeenCalledWith(501);
    });

    it('shows every matching project fully expanded while searching', () => {
        renderTree({ searchTerm: 'mobile' });

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Push notifications' })).toBeInTheDocument();
    });

    it('reports when nothing matches the search', () => {
        renderTree({ projects: [], searchTerm: 'nothing matches this' });

        expect(screen.getByText(/no results match/i)).toBeInTheDocument();
    });

    it('renders a loading skeleton while the list is pending', () => {
        renderTree({ status: 'loading', projects: [] });

        expect(screen.getByRole('status', { name: /loading projects/i })).toBeInTheDocument();
    });

    it('directs the member to their Product Manager or Owner when they are on no project', () => {
        renderTree({ status: 'empty', projects: [] });

        const empty = screen.getByText(/not on any project with tasks/i);

        expect(empty.textContent).toMatch(/product manager/i);
        expect(empty.textContent).toMatch(/owner/i);
    });

    it('says access is gone when the organization is refused', () => {
        renderTree({ status: 'error', errorCode: 'forbidden', projects: [] });

        expect(screen.getByText(/no longer have access to this organization/i)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
    });

    it('renders an error state with a retry control', () => {
        const onRetry = vi.fn();
        renderTree({ status: 'error', projects: [], onRetry });

        fireEvent.click(screen.getByRole('button', { name: /try again/i }));

        expect(onRetry).toHaveBeenCalledTimes(1);
    });
});
