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

describe('RecentlyTimedSection', () => {
    afterEach(cleanup);

    it('lists only tasks that have been tracked, most recent first', () => {
        renderSection();

        const buttons = screen.getAllByRole('button');

        expect(buttons.map((button) => button.textContent)).toEqual([
            expect.stringContaining('Retry queue'),
            expect.stringContaining('Offline sync')
        ]);
        expect(screen.queryByText(/Dark mode audit/)).not.toBeInTheDocument();
    });

    it('labels each entry with its project, since the list spans projects', () => {
        renderSection();

        expect(screen.getByRole('button', { name: /Offline sync/ }).textContent).toContain(
            'Mobile App'
        );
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

        expect(screen.getAllByRole('button')).toHaveLength(5);
    });
});
