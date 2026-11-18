import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RecentTaskRow from '@/renderer/components/sidebar/RecentTaskRow';

const TASK = { id: 501, title: 'Notion sync spike', project: { id: 7, name: 'Chronos' } };

function renderRow(props = {}) {
    return render(
        <RecentTaskRow
            task={TASK}
            selected={false}
            tracked={false}
            timeLabel="1h 46m"
            relativeDay="Yesterday"
            onSelect={() => {}}
            {...props}
        />
    );
}

function rowButton() {
    return screen.getByRole('button', { name: /^Notion sync spike/ });
}

describe('RecentTaskRow', () => {
    afterEach(cleanup);

    it('shows the task name with its project on the line below', () => {
        renderRow();

        const title = screen.getByText('Notion sync spike');
        const project = screen.getByText('Chronos');

        expect(rowButton()).toContainElement(title);
        expect(rowButton()).toContainElement(project);
        expect(title.compareDocumentPosition(project) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING
        );
    });

    it('shows the jira key before the title of a jira task', () => {
        renderRow({ task: { ...TASK, title: 'Login screen', jiraKey: 'MOB-1' } });

        expect(screen.getByText('MOB-1 · Login screen')).toBeInTheDocument();
    });

    it('offers the full task and project on hover', () => {
        renderRow();

        expect(rowButton()).toHaveAttribute('title', 'Notion sync spike · Chronos');
    });

    it('stacks the tracked time above when it was tracked', () => {
        renderRow();

        const time = screen.getByText('1h 46m');
        const day = screen.getByText('Yesterday');

        expect(time.compareDocumentPosition(day) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING
        );
    });

    it('shows the running time with a live dot instead of the day while tracked', () => {
        renderRow({ tracked: true, timeLabel: '00:05', relativeDay: 'Today' });

        expect(rowButton()).toHaveAttribute('data-tracked', 'true');
        expect(screen.getByText('00:05')).toBeInTheDocument();
        expect(screen.queryByText('Today')).not.toBeInTheDocument();
        expect(screen.getByTestId('live-dot')).toBeInTheDocument();
    });

    it('reports itself picked when clicked', () => {
        const onSelect = vi.fn();
        renderRow({ onSelect });

        fireEvent.click(rowButton());

        expect(onSelect).toHaveBeenCalledWith(TASK);
    });

    it('is the only one in the tab order when selected (roving tabindex)', () => {
        const { rerender } = renderRow();

        expect(rowButton()).toHaveAttribute('tabIndex', '-1');
        expect(rowButton()).toHaveAttribute('aria-pressed', 'false');

        rerender(
            <RecentTaskRow
                task={TASK}
                selected={true}
                tracked={false}
                timeLabel="1h 46m"
                relativeDay="Yesterday"
                onSelect={() => {}}
            />
        );

        expect(rowButton()).toHaveAttribute('tabIndex', '0');
        expect(rowButton()).toHaveAttribute('aria-pressed', 'true');
        expect(rowButton()).toHaveFocus();
    });

    it('keeps the pin outside the row so clicking it toggles without picking the task', () => {
        const onSelect = vi.fn();
        const onTogglePin = vi.fn();
        renderRow({ onSelect, onTogglePin });

        const pin = screen.getByRole('button', { name: 'Pin to today: Notion sync spike' });

        expect(pin).toBeEnabled();
        expect(pin).toHaveAttribute('aria-pressed', 'false');
        expect(rowButton()).not.toContainElement(pin);

        fireEvent.click(pin);

        expect(onTogglePin).toHaveBeenCalledWith(TASK);
        expect(onSelect).not.toHaveBeenCalled();
    });

    it('offers to unpin a pinned task', () => {
        renderRow({ pinned: true, onTogglePin: () => {} });

        expect(screen.getByRole('button', { name: 'Unpin Notion sync spike' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
    });

    it('shows only the time when there is no relative day (Today row)', () => {
        renderRow({ relativeDay: undefined, timeLabel: '1h 58m', strong: true });

        expect(screen.getByText('1h 58m')).toBeInTheDocument();
        expect(screen.queryByText('Yesterday')).not.toBeInTheDocument();
        expect(screen.getByText('Notion sync spike')).toHaveClass('font-semibold');
    });

    it('carries its row id for animations', () => {
        const { container } = renderRow({ rowId: 'today:501' });

        expect(container.querySelector('[data-row-id="today:501"]')).not.toBeNull();
    });

    describe('dragging (DTT-165)', () => {
        function wrapper(container) {
            return container.querySelector('[data-row-id="today:501"]');
        }

        function dragOverAt(element, clientY) {
            const event = createEvent.dragOver(element);
            Object.defineProperty(event, 'clientY', { value: clientY });
            fireEvent(element, event);

            return event;
        }

        it('is not draggable and shows no grip unless asked', () => {
            const { container } = renderRow({ rowId: 'today:501' });

            expect(wrapper(container)).not.toHaveAttribute('draggable', 'true');
            expect(container.querySelector('[data-testid="drag-grip"]')).toBeNull();
        });

        it('is draggable with a hidden-from-assistive-tech grip', () => {
            const { container } = renderRow({ rowId: 'today:501', draggable: true });

            expect(wrapper(container)).toHaveAttribute('draggable', 'true');
            expect(container.querySelector('[data-testid="drag-grip"]')).toHaveAttribute(
                'aria-hidden',
                'true'
            );
        });

        it('reports the drag start with the task and marks the drag as a move', () => {
            const onDragStart = vi.fn();
            const { container } = renderRow({ rowId: 'today:501', draggable: true, onDragStart });
            const dataTransfer = { setData: vi.fn(), effectAllowed: '' };

            fireEvent.dragStart(wrapper(container), { dataTransfer });

            expect(onDragStart).toHaveBeenCalledWith(TASK);
            expect(dataTransfer.effectAllowed).toBe('move');
            expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', '501');
        });

        it('shows the dashed placeholder while it is being dragged', () => {
            const { container } = renderRow({
                rowId: 'today:501',
                draggable: true,
                dragging: true
            });

            expect(container.querySelector('[data-testid="drag-placeholder"]')).not.toBeNull();
        });

        it.each(['before', 'after'])('draws the drop line %s the row', (position) => {
            const { container } = renderRow({ rowId: 'today:501', dropIndicator: position });

            expect(container.querySelector(`[data-testid="drop-line-${position}"]`)).not.toBeNull();
        });

        it('reports where over the row a drag hovers, from the pointer against the midpoint', () => {
            const onDragOver = vi.fn();
            const { container } = renderRow({ rowId: 'today:501', onDragOver });
            const element = wrapper(container);
            vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({ top: 100, height: 40 });

            const above = dragOverAt(element, 110);
            dragOverAt(element, 130);

            expect(onDragOver).toHaveBeenNthCalledWith(1, TASK, 'before');
            expect(onDragOver).toHaveBeenNthCalledWith(2, TASK, 'after');
            expect(above.defaultPrevented).toBe(true);
        });

        it('leaves foreign drags alone when it is not a drop target', () => {
            const { container } = renderRow({ rowId: 'today:501' });

            expect(dragOverAt(wrapper(container), 110).defaultPrevented).toBe(false);
        });

        it('reports the drop and the drag end', () => {
            const onDrop = vi.fn();
            const onDragEnd = vi.fn();
            const { container } = renderRow({
                rowId: 'today:501',
                draggable: true,
                onDragOver: () => {},
                onDrop,
                onDragEnd
            });

            fireEvent.drop(wrapper(container));
            fireEvent.dragEnd(wrapper(container));

            expect(onDrop).toHaveBeenCalledTimes(1);
            expect(onDragEnd).toHaveBeenCalledTimes(1);
        });
    });
});
