import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import TimerScreen from '@/screens/TimerScreen';

const TASKS = [
    { id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } },
    { id: 503, title: 'Dark mode audit', project: { id: 9, name: 'Atlas Redesign' } }
];

const ORGANIZATIONS = [
    { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member', isCurrent: false },
    { id: 13, slug: 'counting-works', name: 'CountingWorks', role: 'admin', isCurrent: true }
];

function mockApi({ organizations = ORGANIZATIONS, tasks = [] } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations })
        },
        tasks: {
            listAssigned: vi.fn().mockResolvedValue({ ok: true, tasks })
        }
    };
}

describe('TimerScreen organizations', () => {
    beforeEach(() => {
        mockApi();
    });

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('opens on the organization flagged as current', async () => {
        render(<TimerScreen email="member@example.com" />);

        expect(await screen.findByRole('button', { name: /CountingWorks/ })).toBeInTheDocument();
    });

    it('falls back to the first organization when none is flagged current', async () => {
        mockApi({
            organizations: ORGANIZATIONS.map((organization) => ({
                ...organization,
                isCurrent: false
            }))
        });

        render(<TimerScreen email="member@example.com" />);

        expect(await screen.findByRole('button', { name: /Atlas Labs/ })).toBeInTheDocument();
    });

    it('shows an empty state when the member belongs to no organization', async () => {
        mockApi({ organizations: [] });

        render(<TimerScreen email="member@example.com" />);

        expect(await screen.findByText(/no organizations/i)).toBeInTheDocument();
    });
});

describe('TimerScreen start gate', () => {
    beforeEach(() => {
        mockApi({ tasks: TASKS });
    });

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    function startButton() {
        return screen.getByRole('button', { name: /start timer/i });
    }

    it('keeps the start control unavailable until a task is picked', async () => {
        render(<TimerScreen email="member@example.com" />);

        const task = await screen.findByRole('button', { name: 'Offline sync' });
        expect(startButton()).toBeDisabled();

        fireEvent.click(task);

        expect(startButton()).toBeEnabled();
    });

    it('replaces the selection when another task is picked', async () => {
        render(<TimerScreen email="member@example.com" />);

        fireEvent.click(await screen.findByRole('button', { name: 'Offline sync' }));
        fireEvent.click(screen.getByRole('button', { name: 'Dark mode audit' }));

        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
        expect(screen.getByRole('button', { name: 'Offline sync' })).toHaveAttribute(
            'aria-pressed',
            'false'
        );
    });

    it('keeps the start control unavailable when the task list fails to load', async () => {
        mockApi();
        window.api.tasks.listAssigned = vi
            .fn()
            .mockResolvedValue({ ok: false, error: { code: 'network_error' } });

        render(<TimerScreen email="member@example.com" />);

        expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument();
        expect(startButton()).toBeDisabled();
    });

    it('keeps the start control unavailable when the member has no assigned tasks', async () => {
        mockApi({ tasks: [] });

        render(<TimerScreen email="member@example.com" />);

        expect(await screen.findByText(/no assigned tasks/i)).toBeInTheDocument();
        expect(startButton()).toBeDisabled();
    });

    it('fetches tasks for the active organization and clears the selection on switch', async () => {
        render(<TimerScreen email="member@example.com" />);

        fireEvent.click(await screen.findByRole('button', { name: 'Offline sync' }));
        expect(startButton()).toBeEnabled();

        expect(window.api.tasks.listAssigned).toHaveBeenCalledWith('counting-works');

        fireEvent.keyDown(screen.getByRole('button', { name: /CountingWorks/ }), {
            key: 'ArrowDown'
        });
        fireEvent.click(await screen.findByRole('menuitem', { name: /Atlas Labs/ }));

        expect(await screen.findByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(window.api.tasks.listAssigned).toHaveBeenCalledWith('atlas-labs');
        expect(startButton()).toBeDisabled();
    });
});
