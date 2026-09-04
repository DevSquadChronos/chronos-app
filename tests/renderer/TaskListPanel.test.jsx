import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import TaskListPanel from '@/screens/TaskListPanel';

const TASKS = [
    { id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } },
    { id: 502, title: 'Push notifications', project: { id: 7, name: 'Mobile App' } },
    { id: 503, title: 'Dark mode audit', project: { id: 9, name: 'Atlas Redesign' } }
];

function renderPanel(props = {}) {
    return render(
        <TaskListPanel
            status="ready"
            tasks={TASKS}
            search=""
            onSearchChange={() => {}}
            selectedTaskId={null}
            onSelectTask={() => {}}
            onRetry={() => {}}
            {...props}
        />
    );
}

describe('TaskListPanel', () => {
    afterEach(cleanup);

    it('groups tasks under their project', () => {
        renderPanel();

        expect(screen.getByText('Mobile App')).toBeInTheDocument();
        expect(screen.getByText('Atlas Redesign')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
    });

    it('shows only the tasks it was given', () => {
        renderPanel();

        expect(
            screen.queryByRole('button', { name: 'Someone elses task' })
        ).not.toBeInTheDocument();
        expect(screen.getAllByRole('button', { name: /sync|notifications|audit/i })).toHaveLength(
            3
        );
    });

    it('reports the picked task and marks it selected', () => {
        const onSelectTask = vi.fn();
        renderPanel({ onSelectTask, selectedTaskId: 503 });

        fireEvent.click(screen.getByRole('button', { name: 'Offline sync' }));

        expect(onSelectTask).toHaveBeenCalledWith(501);
        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
        expect(screen.getByRole('button', { name: 'Offline sync' })).toHaveAttribute(
            'aria-pressed',
            'false'
        );
    });

    it('filters by task title', () => {
        renderPanel({ search: 'offline' });

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Dark mode audit' })).not.toBeInTheDocument();
        expect(screen.queryByText('Atlas Redesign')).not.toBeInTheDocument();
    });

    it('filters by project name, keeping the project heading', () => {
        renderPanel({ search: 'atlas' });

        expect(screen.getByText('Atlas Redesign')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
        expect(screen.queryByText('Mobile App')).not.toBeInTheDocument();
    });

    it('matches case-insensitively', () => {
        renderPanel({ search: 'OFFLINE SYNC' });

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
    });

    it('reports when nothing matches and offers to clear the search', () => {
        const onSearchChange = vi.fn();
        renderPanel({ search: 'nothing matches this', onSearchChange });

        expect(screen.getByText(/no assigned task matches/i)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /clear search/i }));

        expect(onSearchChange).toHaveBeenCalledWith('');
    });

    it('restores the full list when the search is cleared', () => {
        const { rerender } = renderPanel({ search: 'offline' });

        rerender(
            <TaskListPanel
                status="ready"
                tasks={TASKS}
                search=""
                onSearchChange={() => {}}
                selectedTaskId={null}
                onSelectTask={() => {}}
                onRetry={() => {}}
            />
        );

        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
    });

    it('renders a loading state while the list is pending', () => {
        renderPanel({ status: 'loading', tasks: [] });

        expect(screen.getByText(/loading tasks/i)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    it('directs the member to their Product Manager or Owner when nothing is assigned', () => {
        renderPanel({ status: 'empty', tasks: [] });

        const empty = screen.getByText(/no assigned tasks/i);

        expect(empty).toBeInTheDocument();
        expect(empty.textContent).toMatch(/product manager/i);
        expect(empty.textContent).toMatch(/owner/i);
        expect(screen.queryByText(/no assigned task matches/i)).not.toBeInTheDocument();
    });

    it('hides the search box when there is nothing to filter', () => {
        renderPanel({ status: 'empty', tasks: [] });

        expect(screen.queryByPlaceholderText(/search projects & tasks/i)).not.toBeInTheDocument();
    });

    it('says access is gone and offers no retry when the organization is refused', () => {
        renderPanel({ status: 'error', errorCode: 'forbidden', tasks: [] });

        expect(screen.getByText(/no longer have access to this organization/i)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
    });

    it('renders an error state with a retry control', () => {
        const onRetry = vi.fn();
        renderPanel({ status: 'error', tasks: [], onRetry });

        fireEvent.click(screen.getByRole('button', { name: /try again/i }));

        expect(onRetry).toHaveBeenCalledTimes(1);
    });
});
