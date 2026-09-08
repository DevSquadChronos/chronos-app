import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ProjectListPanel from '@/screens/ProjectListPanel';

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

function renderPanel(props = {}) {
    return render(
        <ProjectListPanel
            status="ready"
            projects={PROJECTS}
            search=""
            onSearchChange={() => {}}
            selectedProjectId={null}
            onSelectProject={() => {}}
            onRetry={() => {}}
            {...props}
        />
    );
}

describe('ProjectListPanel', () => {
    afterEach(cleanup);

    it('lists the projects it was given with their task count', () => {
        renderPanel();

        expect(screen.getByRole('button', { name: /Mobile App/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Atlas Redesign/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Mobile App/ }).textContent).toContain('2');
    });

    it('lists no task, only projects', () => {
        renderPanel();

        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Dark mode audit' })).not.toBeInTheDocument();
    });

    it('reports the picked project and marks it selected', () => {
        const onSelectProject = vi.fn();
        renderPanel({ onSelectProject, selectedProjectId: 9 });

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(onSelectProject).toHaveBeenCalledWith(7);
        expect(screen.getByRole('button', { name: /Atlas Redesign/ })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
        expect(screen.getByRole('button', { name: /Mobile App/ })).toHaveAttribute(
            'aria-pressed',
            'false'
        );
    });

    it('reports when nothing matches and offers to clear the search', () => {
        const onSearchChange = vi.fn();
        renderPanel({ projects: [], search: 'nothing matches this', onSearchChange });

        expect(screen.getByText(/no project matches/i)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /clear search/i }));

        expect(onSearchChange).toHaveBeenCalledWith('');
    });

    it('renders a loading state while the list is pending', () => {
        renderPanel({ status: 'loading', projects: [] });

        expect(screen.getByText(/loading projects/i)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Mobile App/ })).not.toBeInTheDocument();
    });

    it('directs the member to their Product Manager or Owner when they are on no project', () => {
        renderPanel({ status: 'empty', projects: [] });

        const empty = screen.getByText(/not on any project with tasks/i);

        expect(empty).toBeInTheDocument();
        expect(empty.textContent).toMatch(/product manager/i);
        expect(empty.textContent).toMatch(/owner/i);
    });

    it('hides the search box when there is nothing to filter', () => {
        renderPanel({ status: 'empty', projects: [] });

        expect(screen.queryByPlaceholderText(/search projects & tasks/i)).not.toBeInTheDocument();
    });

    it('says access is gone and offers no retry when the organization is refused', () => {
        renderPanel({ status: 'error', errorCode: 'forbidden', projects: [] });

        expect(screen.getByText(/no longer have access to this organization/i)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
    });

    it('renders an error state with a retry control', () => {
        const onRetry = vi.fn();
        renderPanel({ status: 'error', projects: [], onRetry });

        fireEvent.click(screen.getByRole('button', { name: /try again/i }));

        expect(onRetry).toHaveBeenCalledTimes(1);
    });
});
