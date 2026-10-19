import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import PinButton from '@/renderer/components/sidebar/PinButton';

describe('PinButton', () => {
    afterEach(cleanup);

    it('offers to pin a task that is not pinned', () => {
        render(<PinButton pinned={false} label="Pin to today: Offline sync" onToggle={() => {}} />);

        const button = screen.getByRole('button', { name: 'Pin to today: Offline sync' });

        expect(button).toHaveAttribute('type', 'button');
        expect(button).toHaveAttribute('aria-pressed', 'false');
        expect(button).toBeEnabled();
        expect(button.querySelector('svg')).not.toHaveAttribute('fill', 'currentColor');
    });

    it('shows a filled pin for a pinned task', () => {
        render(<PinButton pinned label="Unpin Offline sync" onToggle={() => {}} />);

        const button = screen.getByRole('button', { name: 'Unpin Offline sync' });

        expect(button).toHaveAttribute('aria-pressed', 'true');
        expect(button.querySelector('svg')).toHaveAttribute('fill', 'currentColor');
    });

    it('toggles on click', () => {
        const onToggle = vi.fn();
        render(<PinButton pinned={false} label="Pin to today: Offline sync" onToggle={onToggle} />);

        fireEvent.click(screen.getByRole('button'));

        expect(onToggle).toHaveBeenCalledTimes(1);
    });

    it('is focusable and never starts a row drag', () => {
        render(<PinButton pinned={false} label="Pin to today: Offline sync" onToggle={() => {}} />);

        const button = screen.getByRole('button');
        button.focus();

        expect(button).toHaveFocus();
        expect(button).toHaveAttribute('draggable', 'false');
    });

    it('does not reach a parent click handler', () => {
        const onParentClick = vi.fn();
        const onToggle = vi.fn();

        render(
            <div onClick={onParentClick}>
                <PinButton pinned={false} label="Pin to today: Offline sync" onToggle={onToggle} />
            </div>
        );

        fireEvent.click(screen.getByRole('button'));

        expect(onToggle).toHaveBeenCalledTimes(1);
        expect(onParentClick).not.toHaveBeenCalled();
    });
});
