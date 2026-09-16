import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import TaskListPanel from '@/screens/TaskListPanel';

const PROJECT = {
    id: 7,
    name: 'Mobile App',
    tasks: [
        { id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } },
        { id: 502, title: 'Push notifications', project: { id: 7, name: 'Mobile App' } },
        { id: 504, title: 'Retry queue', project: { id: 7, name: 'Mobile App' } }
    ]
};

function renderPanel(props = {}) {
    return render(
        <TaskListPanel
            status="ready"
            project={PROJECT}
            tasks={PROJECT.tasks}
            dailyMs={{}}
            trackedTaskId={null}
            selectedTaskId={null}
            onSelectTask={() => {}}
            {...props}
        />
    );
}

describe('TaskListPanel', () => {
    afterEach(cleanup);

    it('lists every task of the selected project, whoever it is assigned to', () => {
        renderPanel();

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Push notifications' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Retry queue' })).toBeInTheDocument();
    });

    it('heads the list with the project name and its task count', () => {
        renderPanel();

        expect(screen.getByRole('heading', { name: 'Mobile App' })).toBeInTheDocument();
        expect(screen.getByText('3 tasks')).toBeInTheDocument();
    });

    it('reports the picked task and marks it selected', () => {
        const onSelectTask = vi.fn();
        renderPanel({ onSelectTask, selectedTaskId: 502 });

        fireEvent.click(screen.getByRole('button', { name: 'Offline sync' }));

        expect(onSelectTask).toHaveBeenCalledWith(501);
        expect(screen.getByRole('button', { name: 'Push notifications' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
        expect(screen.getByRole('button', { name: 'Offline sync' })).toHaveAttribute(
            'aria-pressed',
            'false'
        );
    });

    it('shows only the tasks it was given', () => {
        renderPanel({ tasks: [PROJECT.tasks[2]] });

        expect(screen.getByRole('button', { name: 'Retry queue' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
        expect(screen.getByText('1 task')).toBeInTheDocument();
    });

    describe("the day's time per task", () => {
        it('renders the total beside the task, compact', () => {
            renderPanel({ dailyMs: { 501: 8_013_000, 502: 46_000 } });

            expect(screen.getByRole('button', { name: /Offline sync/ }).textContent).toContain(
                '2h 13m'
            );
            expect(
                screen.getByRole('button', { name: /Push notifications/ }).textContent
            ).toContain('46s');
        });

        it('renders nothing for a task with no time today', () => {
            renderPanel({ dailyMs: { 501: 8_013_000 } });

            expect(screen.getByRole('button', { name: 'Retry queue' }).textContent).toBe(
                'Retry queue'
            );
        });

        it('marks the tracked task and reads it as a clock', () => {
            renderPanel({ dailyMs: { 501: 8_013_000, 502: 46_000 }, trackedTaskId: 501 });

            const tracked = screen.getByRole('button', { name: /Offline sync/ });
            const other = screen.getByRole('button', { name: /Push notifications/ });

            expect(tracked).toHaveAttribute('data-tracked', 'true');
            expect(tracked.textContent).toContain('02:13:33');
            expect(other).not.toHaveAttribute('data-tracked');
            expect(other.textContent).toContain('46s');
        });
    });

    it('asks for a project while none is selected', () => {
        renderPanel({ project: null });

        expect(screen.getByText(/select a project to see its tasks/i)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    it('stays quiet while the list is not ready', () => {
        renderPanel({ status: 'loading', project: null });

        expect(screen.queryByText(/select a project/i)).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    describe('while a search is active', () => {
        const MATCHES = [
            PROJECT.tasks[2],
            { id: 505, title: 'Retry backoff', project: { id: 9, name: 'Atlas Redesign' } }
        ];

        function renderSearch(props = {}) {
            return renderPanel({
                project: null,
                tasks: MATCHES,
                searchTerm: 'retry',
                listedProjectIds: new Set([7]),
                ...props
            });
        }

        it('lists the matching tasks of every project under one heading', () => {
            renderSearch();

            expect(screen.getByRole('heading', { name: /matching tasks/i })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /Retry queue/ })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /Retry backoff/ })).toBeInTheDocument();
            expect(screen.getByText('2 tasks')).toBeInTheDocument();
        });

        it('labels a task whose project is not listed on the left', () => {
            renderSearch();

            expect(screen.getByRole('button', { name: /Retry backoff/ }).textContent).toContain(
                'Atlas Redesign'
            );
        });

        it('leaves a task whose project is listed on the left unlabelled', () => {
            renderSearch();

            expect(screen.getByRole('button', { name: /Retry queue/ }).textContent).not.toContain(
                'Mobile App'
            );
        });

        it('reports the picked task from the results', () => {
            const onSelectTask = vi.fn();
            renderSearch({ onSelectTask });

            fireEvent.click(screen.getByRole('button', { name: /Retry backoff/ }));

            expect(onSelectTask).toHaveBeenCalledWith(505);
        });

        it('says no task matches when the results are empty', () => {
            renderSearch({ tasks: [] });

            expect(screen.getByText(/no task matches/i)).toBeInTheDocument();
            expect(screen.getByText(/retry/)).toBeInTheDocument();
            expect(screen.queryByText(/select a project/i)).not.toBeInTheDocument();
        });
    });
});
