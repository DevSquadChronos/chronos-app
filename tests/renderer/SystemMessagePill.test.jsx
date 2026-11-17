import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import SystemMessagePill from '@/renderer/components/timer/SystemMessagePill';

const KEY = 'chronos-system-message';

function seed(record) {
    localStorage.setItem(KEY, JSON.stringify(record));
}

describe('SystemMessagePill', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 10, 11, 15, 0, 0));
        localStorage.clear();
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        localStorage.clear();
    });

    it('shows the message as a button with the emoji hidden from assistive tech', () => {
        seed({
            day: '2026-11-11',
            hidden: false,
            currentId: 'fun-sloths',
            recentIds: ['fun-sloths']
        });

        render(<SystemMessagePill />);

        const button = screen.getByRole('button', {
            name: 'Reminder: even sloths finish things. Eventually.'
        });

        expect(button).toBeInTheDocument();
        expect(screen.getByText('🦥')).toHaveAttribute('aria-hidden', 'true');
    });

    it('offers another message on click', () => {
        seed({
            day: '2026-11-11',
            hidden: false,
            currentId: 'fun-sloths',
            recentIds: ['fun-sloths']
        });
        vi.spyOn(Math, 'random').mockReturnValue(0);

        render(<SystemMessagePill />);

        const button = screen.getByRole('button', {
            name: 'Reminder: even sloths finish things. Eventually.'
        });

        expect(button).toHaveAttribute('title', 'Show another message');

        fireEvent.click(button);

        expect(
            screen.queryByRole('button', {
                name: 'Reminder: even sloths finish things. Eventually.'
            })
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Small steps still count as progress. Keep going.' })
        ).toBeInTheDocument();
    });

    it('hides the pill from a sibling close button', () => {
        seed({
            day: '2026-11-11',
            hidden: false,
            currentId: 'fun-sloths',
            recentIds: ['fun-sloths']
        });

        const { container } = render(<SystemMessagePill />);

        const message = screen.getByRole('button', {
            name: 'Reminder: even sloths finish things. Eventually.'
        });
        const close = screen.getByRole('button', { name: 'Hide for today' });

        expect(message).not.toContainElement(close);
        expect(close.parentElement).toBe(message.parentElement);

        fireEvent.click(close);

        expect(screen.queryByRole('button')).not.toBeInTheDocument();
        expect(container).toBeEmptyDOMElement();
    });

    it('stays hidden when the day was already hidden', () => {
        seed({
            day: '2026-11-11',
            hidden: true,
            currentId: 'fun-sloths',
            recentIds: ['fun-sloths']
        });

        const { container } = render(<SystemMessagePill />);

        expect(container).toBeEmptyDOMElement();
    });

    it('picks and shows a message on first open', () => {
        render(<SystemMessagePill />);

        expect(screen.getAllByRole('button')).not.toHaveLength(0);
        expect(JSON.parse(localStorage.getItem(KEY)).currentId).toBeTruthy();
    });
});
