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

        expect(screen.getByRole('button', { name: /^Offline sync/ })).toBeInTheDocument();
    });

    it('shows the jira key before the title of a jira task', () => {
        renderNode({ task: { ...TASK, title: 'Login screen', jiraKey: 'MOB-1' } });

        expect(screen.getByRole('button', { name: /^MOB-1 · Login screen/ })).toBeInTheDocument();
    });

    it('reports itself picked when clicked', () => {
        const onSelect = vi.fn();
        renderNode({ onSelect });

        fireEvent.click(screen.getByRole('button', { name: /^Offline sync/ }));

        expect(onSelect).toHaveBeenCalledWith(TASK);
    });

    it('marks a selected task distinctly from an unselected one', () => {
        renderNode({ selected: true });

        expect(screen.getByRole('button', { name: /^Offline sync/ })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
    });

    it('marks an actively tracked task distinctly from a merely selected one', () => {
        renderNode({ selected: true, tracked: true, running: true, dailyMs: 8_013_000 });

        const node = screen.getByRole('button', { name: /^Offline sync/ });

        expect(node).toHaveAttribute('data-tracked', 'true');
        expect(node.textContent).toContain('02:13:33');
    });

    it('shows the compact daily total instead of the live clock for a paused tracked task', () => {
        renderNode({ tracked: true, running: false, dailyMs: 6_000 });

        const node = screen.getByRole('button', { name: /^Offline sync/ });

        expect(node).toHaveAttribute('data-tracked', 'true');
        expect(node.textContent).toContain('<1m');
        expect(node.textContent).not.toContain('00:00:06');
    });

    it('shows the compact daily total for a task that is not actively tracked', () => {
        renderNode({ dailyMs: 46_000 });

        expect(screen.getByRole('button', { name: /^Offline sync/ }).textContent).toContain('<1m');
    });

    it('shows no daily total for an untracked task with no time today', () => {
        renderNode({ dailyMs: 0 });

        expect(screen.getByRole('button', { name: /^Offline sync/ }).textContent).toBe(
            'Offline sync'
        );
    });

    it('scrolls itself into view when it becomes selected', () => {
        const { rerender } = renderNode({ selected: false });
        const node = screen.getByRole('button', { name: /^Offline sync/ });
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
        screen.getByRole('button', { name: /^Offline sync/ }).scrollIntoView = scrollIntoView;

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

        expect(screen.getByRole('button', { name: /^Offline sync/ })).toHaveAttribute(
            'tabIndex',
            '-1'
        );
    });

    it('rejoins the tab order and takes real keyboard focus when selected', () => {
        const { rerender } = renderNode({ selected: false });
        const node = screen.getByRole('button', { name: /^Offline sync/ });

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

    it('offers a pin beside the row', () => {
        renderNode({ onTogglePin: () => {} });

        const pin = screen.getByRole('button', { name: 'Pin to today: Offline sync' });

        expect(pin).toBeEnabled();
        expect(pin).toHaveAttribute('aria-pressed', 'false');
    });

    it('shows the pinned state', () => {
        renderNode({ pinned: true, onTogglePin: () => {} });

        expect(screen.getByRole('button', { name: 'Unpin Offline sync' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
    });

    it('keeps the pin outside the row button so clicking it toggles without picking the task', () => {
        const onSelect = vi.fn();
        const onTogglePin = vi.fn();
        renderNode({ onSelect, onTogglePin });

        const pin = screen.getByRole('button', { name: 'Pin to today: Offline sync' });
        const row = screen.getByRole('button', { name: /^Offline sync/ });

        expect(row).not.toContainElement(pin);

        fireEvent.click(pin);

        expect(onTogglePin).toHaveBeenCalledWith(TASK);
        expect(onSelect).not.toHaveBeenCalled();
    });

    it('carries its row id for animations', () => {
        const { container } = renderNode({ rowId: 'projects:501' });

        expect(container.querySelector('[data-row-id="projects:501"]')).not.toBeNull();
    });

    it('can be dragged as a source but is never a drop target (DTT-165)', () => {
        const onDragStart = vi.fn();
        const onDragEnd = vi.fn();
        const { container } = renderNode({
            rowId: 'projects:501',
            draggable: true,
            onDragStart,
            onDragEnd
        });
        const wrapper = container.querySelector('[data-row-id="projects:501"]');

        expect(wrapper).toHaveAttribute('draggable', 'true');
        expect(container.querySelector('[data-testid="drag-grip"]')).not.toBeNull();

        fireEvent.dragStart(wrapper, { dataTransfer: { setData: vi.fn() } });
        fireEvent.dragEnd(wrapper);

        expect(onDragStart).toHaveBeenCalledWith(TASK);
        expect(onDragEnd).toHaveBeenCalledTimes(1);
        expect(fireEvent.dragOver(wrapper)).toBe(true);
    });

    it('shows the dashed placeholder while dragged (DTT-165)', () => {
        const { container } = renderNode({
            rowId: 'projects:501',
            draggable: true,
            dragging: true
        });

        expect(container.querySelector('[data-testid="drag-placeholder"]')).not.toBeNull();
    });
});
