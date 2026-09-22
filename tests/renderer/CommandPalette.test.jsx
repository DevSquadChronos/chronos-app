import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import CommandPalette from '@/components/command-palette/CommandPalette';

const ACTIONS = [
    { id: 'start', label: 'Start selected task', onRun: vi.fn() },
    { id: 'create', label: 'Create new task', shortcutHint: 'C', onRun: vi.fn() }
];

function renderPalette(props = {}) {
    return render(
        <CommandPalette open={true} onOpenChange={vi.fn()} actions={ACTIONS} {...props} />
    );
}

describe('CommandPalette', () => {
    afterEach(cleanup);

    it('lists every provided action', () => {
        renderPalette();

        expect(screen.getByText('Start selected task')).toBeInTheDocument();
        expect(screen.getByText('Create new task')).toBeInTheDocument();
    });

    it('runs the action and closes when an item is picked', () => {
        const onOpenChange = vi.fn();
        const onRun = vi.fn();
        renderPalette({
            actions: [{ id: 'start', label: 'Start selected task', onRun }],
            onOpenChange
        });

        fireEvent.click(screen.getByText('Start selected task'));

        expect(onRun).toHaveBeenCalled();
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('does not render anything when closed', () => {
        renderPalette({ open: false });

        expect(screen.queryByText('Start selected task')).not.toBeInTheDocument();
    });

    it('wraps around when navigating past the top or bottom with the arrow keys', () => {
        renderPalette();

        const input = screen.getByPlaceholderText('Search actions...');

        expect(screen.getByRole('option', { name: /Start selected task/ })).toHaveAttribute(
            'aria-selected',
            'true'
        );

        fireEvent.keyDown(input, { key: 'ArrowUp' });

        expect(screen.getByRole('option', { name: /Create new task/ })).toHaveAttribute(
            'aria-selected',
            'true'
        );

        fireEvent.keyDown(input, { key: 'ArrowDown' });

        expect(screen.getByRole('option', { name: /Start selected task/ })).toHaveAttribute(
            'aria-selected',
            'true'
        );
    });

    it('does not run or close on a disabled action', () => {
        const onOpenChange = vi.fn();
        const onRun = vi.fn();
        renderPalette({
            actions: [{ id: 'start', label: 'Start selected task', disabled: true, onRun }],
            onOpenChange
        });

        fireEvent.click(screen.getByText('Start selected task'));

        expect(onRun).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalled();
    });
});
