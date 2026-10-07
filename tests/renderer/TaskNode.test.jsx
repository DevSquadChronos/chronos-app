import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import TaskNode from '@/renderer/components/sidebar/TaskNode';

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

        expect(onSelect).toHaveBeenCalledWith(TASK);
    });

    it('marks a selected task distinctly from an unselected one', () => {
        renderNode({ selected: true });

        expect(screen.getByRole('button', { name: /Offline sync/ })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
    });

    it('marks an actively tracked task distinctly from a merely selected one', () => {
        renderNode({ selected: true, tracked: true, running: true, dailyMs: 8_013_000 });

        const node = screen.getByRole('button', { name: /Offline sync/ });

        expect(node).toHaveAttribute('data-tracked', 'true');
        expect(node.textContent).toContain('02:13:33');
    });

    it('shows the compact daily total instead of the live clock for a paused tracked task', () => {
        renderNode({ tracked: true, running: false, dailyMs: 6_000 });

        const node = screen.getByRole('button', { name: /Offline sync/ });

        expect(node).toHaveAttribute('data-tracked', 'true');
        expect(node.textContent).toContain('<1m');
        expect(node.textContent).not.toContain('00:00:06');
    });

    it('shows the compact daily total for a task that is not actively tracked', () => {
        renderNode({ dailyMs: 46_000 });

        expect(screen.getByRole('button', { name: /Offline sync/ }).textContent).toContain('<1m');
    });

    it('shows no daily total for an untracked task with no time today', () => {
        renderNode({ dailyMs: 0 });

        expect(screen.getByRole('button', { name: /Offline sync/ }).textContent).toBe(
            'Offline sync'
        );
    });

    it('scrolls itself into view when it becomes selected', () => {
        const { rerender } = renderNode({ selected: false });
        const node = screen.getByRole('button', { name: /Offline sync/ });
        const scrollIntoView = vi.fn();
        node.scrollIntoView = scrollIntoView;

        rerender(
            <TaskNode task={TASK} selected={true} tracked={false} dailyMs={0} onSelect={() => {}} />
        );

        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    });

    it('does not scroll when it stays unselected', () => {
        const node = renderNode({ selected: false });
        const scrollIntoView = vi.fn();
        screen.getByRole('button', { name: /Offline sync/ }).scrollIntoView = scrollIntoView;

        node.rerender(
            <TaskNode
                task={TASK}
                selected={false}
                tracked={false}
                dailyMs={0}
                onSelect={() => {}}
            />
        );

        expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it('is the only one in the tab order when selected (roving tabindex)', () => {
        renderNode({ selected: false });

        expect(screen.getByRole('button', { name: /Offline sync/ })).toHaveAttribute(
            'tabIndex',
            '-1'
        );
    });

    it('rejoins the tab order and takes real keyboard focus when selected', () => {
        const { rerender } = renderNode({ selected: false });
        const node = screen.getByRole('button', { name: /Offline sync/ });

        rerender(
            <TaskNode task={TASK} selected={true} tracked={false} dailyMs={0} onSelect={() => {}} />
        );

        expect(node).toHaveAttribute('tabIndex', '0');
        expect(node).toHaveFocus();
    });

    it('does not steal focus from a text input when it mounts already selected', () => {
        const input = document.createElement('input');
        document.body.appendChild(input);
        input.focus();

        renderNode({ selected: true });

        expect(input).toHaveFocus();

        document.body.removeChild(input);
    });
});
