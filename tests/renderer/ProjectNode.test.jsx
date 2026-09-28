import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ProjectNode from '@/renderer/components/sidebar/ProjectNode';

const PROJECT = {
    id: 7,
    name: 'Mobile App',
    tasks: [
        { id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } },
        { id: 502, title: 'Push notifications', project: { id: 7, name: 'Mobile App' } }
    ]
};

function renderNode(props = {}) {
    return render(
        <ProjectNode
            project={PROJECT}
            isExpanded={false}
            onToggleExpand={() => {}}
            selectedTaskId={null}
            trackedTaskId={null}
            dailyMs={{}}
            onSelectTask={() => {}}
            {...props}
        />
    );
}

describe('ProjectNode', () => {
    afterEach(cleanup);

    it('shows the project name and its task count', () => {
        renderNode();

        expect(screen.getByRole('button', { name: /Mobile App/ }).textContent).toContain('2');
    });

    it('hides its tasks while collapsed', () => {
        renderNode({ isExpanded: false });

        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    it('reveals its tasks while expanded', () => {
        renderNode({ isExpanded: true });

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Push notifications' })).toBeInTheDocument();
    });

    it('reports itself toggled when its row is clicked, without picking a task', () => {
        const onToggleExpand = vi.fn();
        renderNode({ onToggleExpand });

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(onToggleExpand).toHaveBeenCalledWith(7);
    });

    it('exposes its expanded state for assistive tech', () => {
        renderNode({ isExpanded: true });

        expect(screen.getByRole('button', { name: /Mobile App/ })).toHaveAttribute(
            'aria-expanded',
            'true'
        );
    });

    it('shows a placeholder instead of an empty list when a project has no tasks', () => {
        renderNode({ project: { id: 8, name: 'Empty Project', tasks: [] }, isExpanded: true });

        expect(screen.getByText(/no tasks/i)).toBeInTheDocument();
    });

    it('shows a chevron that flips to reflect the expanded state', () => {
        const { rerender } = renderNode({ isExpanded: false });

        expect(document.querySelector('.lucide-chevron-down')).toBeInTheDocument();
        expect(document.querySelector('.lucide-chevron-up')).not.toBeInTheDocument();

        rerender(
            <ProjectNode
                project={PROJECT}
                isExpanded={true}
                onToggleExpand={() => {}}
                selectedTaskId={null}
                trackedTaskId={null}
                dailyMs={{}}
                onSelectTask={() => {}}
            />
        );

        expect(document.querySelector('.lucide-chevron-up')).toBeInTheDocument();
        expect(document.querySelector('.lucide-chevron-down')).not.toBeInTheDocument();
    });
});
