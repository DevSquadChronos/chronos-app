import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Hourglass } from 'lucide-react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ToastStack from '@/renderer/components/toast/ToastStack';
import { useToasts } from '@/renderer/contexts/ToastProvider';
import { WithToasts } from './test-utils/providers';

let api = null;

function Capture() {
    api = useToasts();

    return null;
}

function renderStack() {
    return render(
        <WithToasts>
            <Capture />
            <ToastStack />
        </WithToasts>
    );
}

function push(toast) {
    let id;

    act(() => {
        id = api.push(toast);
    });

    return id;
}

describe('ToastStack', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        api = null;
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it('renders a toast with its title, body, icon and action', () => {
        const onClick = vi.fn();

        renderStack();
        push({
            tone: 'neutral',
            icon: Hourglass,
            title: '10 minutes left',
            body: 'Design system audit · 1h 30m timebox',
            action: { label: 'Pause', onClick },
            duration: 0
        });

        const toast = screen.getByRole('status');
        expect(toast).toHaveTextContent('10 minutes left');
        expect(toast).toHaveTextContent('Design system audit · 1h 30m timebox');

        fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('shows at most three toasts, newest first', () => {
        renderStack();

        for (const title of ['one', 'two', 'three', 'four']) {
            push({ title, duration: 0 });
        }

        const titles = screen.getAllByRole('status').map((toast) => toast.textContent);
        expect(titles).toHaveLength(3);
        expect(titles[0]).toContain('four');
        expect(titles.join(' ')).not.toContain('one');
    });

    it('removes a toast with its dismiss button', () => {
        renderStack();
        push({ title: 'Timebox removed', duration: 0 });

        fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

        expect(screen.queryByText('Timebox removed')).not.toBeInTheDocument();
    });

    it('auto-dismisses after its duration, pausing while hovered', () => {
        renderStack();
        push({ title: 'Timebox updated', duration: 2400 });

        fireEvent.mouseEnter(screen.getByRole('status'));
        act(() => vi.advanceTimersByTime(5000));
        expect(screen.getByText('Timebox updated')).toBeInTheDocument();

        fireEvent.mouseLeave(screen.getByRole('status'));
        act(() => vi.advanceTimersByTime(2400));
        expect(screen.queryByText('Timebox updated')).not.toBeInTheDocument();
    });

    it('keeps a toast with no duration', () => {
        renderStack();
        push({ title: 'Timebox reached', body: 'Task · 1h 30m · Timer paused', duration: 0 });

        act(() => vi.advanceTimersByTime(60_000));

        expect(screen.getByText('Timebox reached')).toBeInTheDocument();
    });

    it('clears toasts of one kind', () => {
        renderStack();
        push({ kind: 'confirmation', title: 'Timebox set · 3h', duration: 0 });
        push({ kind: 'alert', title: 'Timebox reached', duration: 0 });

        act(() => api.clear('confirmation'));

        expect(screen.queryByText('Timebox set · 3h')).not.toBeInTheDocument();
        expect(screen.getByText('Timebox reached')).toBeInTheDocument();
    });

    it('renders markup in text as plain text', () => {
        renderStack();
        push({ title: '<b>bold</b>', duration: 0 });

        expect(screen.getByText('<b>bold</b>')).toBeInTheDocument();
    });
});
