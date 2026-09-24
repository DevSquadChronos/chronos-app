import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import RecentlyTimedSection from '@/components/sidebar/RecentlyTimedSection';

const TASKS = [
    {
        id: 501,
        title: 'Offline sync',
        project: { id: 7, name: 'Mobile App' },
        lastTrackedAt: '2026-09-22T09:00:00.000Z'
    },
    {
        id: 502,
        title: 'Retry queue',
        project: { id: 7, name: 'Mobile App' },
        lastTrackedAt: '2026-09-22T11:00:00.000Z'
    },
    {
        id: 503,
        title: 'Dark mode audit',
        project: { id: 9, name: 'Atlas Redesign' },
        lastTrackedAt: null
    }
];

function renderSection(props = {}) {
    return render(
        <RecentlyTimedSection
            tasks={TASKS}
            selectedTaskId={null}
            trackedTaskId={null}
            dailyMs={{}}
            onSelectTask={() => {}}
            {...props}
        />
    );
}

function taskButtons() {
    return screen
        .getAllByRole('button')
        .filter((button) => button.getAttribute('aria-expanded') === null);
}

describe('RecentlyTimedSection', () => {
    afterEach(cleanup);

    it('lists only tasks that have been tracked, most recent first', () => {
        renderSection();

        expect(taskButtons().map((button) => button.textContent)).toEqual([
            expect.stringContaining('Retry queue'),
            expect.stringContaining('Offline sync')
        ]);
        expect(screen.queryByText(/Dark mode audit/)).not.toBeInTheDocument();
    });

    it('groups entries under a project header instead of a per-task label', () => {
        renderSection();

        expect(screen.getByText('Mobile App')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Offline sync/ }).textContent).not.toContain(
            'Mobile App'
        );
    });

    it('shows a separate header per project when recent tasks span projects', () => {
        renderSection({
            tasks: [
                {
                    id: 501,
                    title: 'Offline sync',
                    project: { id: 7, name: 'Mobile App' },
                    lastTrackedAt: '2026-09-22T09:00:00.000Z'
                },
                {
                    id: 503,
                    title: 'Dark mode audit',
                    project: { id: 9, name: 'Atlas Redesign' },
                    lastTrackedAt: '2026-09-22T10:00:00.000Z'
                }
            ]
        });

        expect(screen.getByText('Mobile App')).toBeInTheDocument();
        expect(screen.getByText('Atlas Redesign')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    it('reports the picked task', () => {
        const onSelectTask = vi.fn();
        renderSection({ onSelectTask });

        fireEvent.click(screen.getByRole('button', { name: /Retry queue/ }));

        expect(onSelectTask).toHaveBeenCalledWith(502);
    });

    it('renders nothing when no task has ever been tracked', () => {
        const { container } = renderSection({
            tasks: TASKS.map((task) => ({ ...task, lastTrackedAt: null }))
        });

        expect(container).toBeEmptyDOMElement();
    });

    it('caps the list at a small fixed number of entries', () => {
        const many = Array.from({ length: 8 }, (_, index) => ({
            id: index + 1,
            title: `Task ${index + 1}`,
            project: { id: 1, name: 'Mobile App' },
            lastTrackedAt: new Date(2026, 8, 22, index).toISOString()
        }));

        renderSection({ tasks: many });

        expect(taskButtons()).toHaveLength(5);
    });

    it('lets the member collapse a recent project group, like the projects section', () => {
        renderSection();

        expect(screen.getByRole('button', { name: 'Retry queue' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(screen.queryByRole('button', { name: 'Retry queue' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(screen.getByRole('button', { name: 'Retry queue' })).toBeInTheDocument();
    });

    it('closes the open project group when a different one is opened', () => {
        renderSection({
            tasks: [
                {
                    id: 501,
                    title: 'Offline sync',
                    project: { id: 7, name: 'Mobile App' },
                    lastTrackedAt: '2026-09-22T09:00:00.000Z'
                },
                {
                    id: 503,
                    title: 'Dark mode audit',
                    project: { id: 9, name: 'Atlas Redesign' },
                    lastTrackedAt: '2026-09-22T10:00:00.000Z'
                }
            ]
        });

        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Dark mode audit' })).not.toBeInTheDocument();
    });

    it('follows autoExpandProjectId, like the projects section does', () => {
        const props = {
            tasks: [
                {
                    id: 501,
                    title: 'Offline sync',
                    project: { id: 7, name: 'Mobile App' },
                    lastTrackedAt: '2026-09-22T09:00:00.000Z'
                },
                {
                    id: 503,
                    title: 'Dark mode audit',
                    project: { id: 9, name: 'Atlas Redesign' },
                    lastTrackedAt: '2026-09-22T10:00:00.000Z'
                }
            ]
        };

        const { rerender } = renderSection({ ...props, autoExpandProjectId: null });

        // Defaults to its own first group when nothing is selected yet.
        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();

        rerender(
            <RecentlyTimedSection
                selectedTaskId={501}
                trackedTaskId={null}
                dailyMs={{}}
                onSelectTask={() => {}}
                autoExpandProjectId={7}
                {...props}
            />
        );

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Dark mode audit' })).not.toBeInTheDocument();
    });
});
