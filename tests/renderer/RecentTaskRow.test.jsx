import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

    it('keeps a disabled pin outside the row so clicking it never picks the task', () => {
        const onSelect = vi.fn();
        renderRow({ onSelect });

        const pin = screen.getByRole('button', { name: 'Pin to today: Notion sync spike' });

        expect(pin).toBeDisabled();
        expect(rowButton()).not.toContainElement(pin);

        fireEvent.click(pin);

        expect(onSelect).not.toHaveBeenCalled();
    });
});
