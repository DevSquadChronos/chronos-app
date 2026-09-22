import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import TaskNode from '@/components/sidebar/TaskNode';

const TASK = { id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } };

function renderNode(props = {}) {
    return render(
        <TaskNode
            task={TASK}
            selected={false}
            tracked={false}
            dailyMs={0}
            onSelect={() => {}}
            {...props}
        />
    );
}

describe('TaskNode', () => {
    afterEach(cleanup);

    it('renders the task title', () => {
        renderNode();

        expect(screen.getByRole('button', { name: /Offline sync/ })).toBeInTheDocument();
    });

    it('reports itself picked when clicked', () => {
        const onSelect = vi.fn();
        renderNode({ onSelect });

        fireEvent.click(screen.getByRole('button', { name: /Offline sync/ }));

        expect(onSelect).toHaveBeenCalledWith(501);
    });

    it('marks a selected task distinctly from an unselected one', () => {
        renderNode({ selected: true });

        expect(screen.getByRole('button', { name: /Offline sync/ })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
    });

    it('marks an actively tracked task distinctly from a merely selected one', () => {
        renderNode({ selected: true, tracked: true, dailyMs: 8_013_000 });

        const node = screen.getByRole('button', { name: /Offline sync/ });

        expect(node).toHaveAttribute('data-tracked', 'true');
        expect(node.textContent).toContain('02:13:33');
    });

    it('shows the compact daily total for a task that is not actively tracked', () => {
        renderNode({ dailyMs: 46_000 });

        expect(screen.getByRole('button', { name: /Offline sync/ }).textContent).toContain('46s');
    });

    it('shows an optional project label for cross-project listings', () => {
        renderNode({ projectLabel: 'Mobile App' });

        expect(screen.getByRole('button', { name: /Offline sync/ }).textContent).toContain(
            'Mobile App'
        );
    });
});
