import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import TimerScreen from '@/screens/TimerScreen';

const TASKS = [
    { id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } },
    { id: 503, title: 'Dark mode audit', project: { id: 9, name: 'Atlas Redesign' } }
];

const ORGANIZATIONS = [
    { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member', isCurrent: false },
    { id: 13, slug: 'counting-works', name: 'CountingWorks', role: 'admin', isCurrent: true }
];

function trackingSnapshot(overrides = {}) {
    return {
        sessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'counting-works',
        task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        accumulatedMs: 0,
        runningSince: null,
        syncState: 'pending',
        ...overrides
    };
}

function mockApi({ organizations = ORGANIZATIONS, tasks = [], tracking = null } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations })
        },
        tasks: {
            listAssigned: vi.fn().mockResolvedValue({ ok: true, tasks })
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking }),
            start: vi.fn().mockResolvedValue({ ok: true, tracking: trackingSnapshot() }),
            pause: vi.fn().mockResolvedValue({
                ok: true,
                tracking: trackingSnapshot({ status: 'paused' })
            }),
            resume: vi.fn().mockResolvedValue({ ok: true, tracking: trackingSnapshot() }),
            stop: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            onStateChanged: vi.fn().mockReturnValue(() => {})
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

describe('TimerScreen tracking', () => {
    beforeEach(() => {
        mockApi({ tasks: TASKS });
    });

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('starts a session against the picked task in the active organization', async () => {
        render(<TimerScreen email="member@example.com" />);

        fireEvent.click(await screen.findByRole('button', { name: 'Offline sync' }));
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));

        expect(window.api.tracking.start).toHaveBeenCalledWith({
            organizationSlug: 'counting-works',
            taskId: 501,
            taskTitle: 'Offline sync',
            projectName: 'Mobile App'
        });
    });

    it('clears the picked task when the session stops, re-arming the gate', async () => {
        render(<TimerScreen email="member@example.com" />);

        fireEvent.click(await screen.findByRole('button', { name: 'Offline sync' }));
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));

        fireEvent.click(await screen.findByRole('button', { name: /stop timer/i }));

        expect(await screen.findByRole('button', { name: /start timer/i })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Offline sync' })).toHaveAttribute(
            'aria-pressed',
            'false'
        );
    });

    it('adopts a session that was already open when the screen mounted', async () => {
        mockApi({ tasks: TASKS, tracking: trackingSnapshot() });

        render(<TimerScreen email="member@example.com" />);

        expect(await screen.findByRole('button', { name: /pause timer/i })).toBeInTheDocument();
    });

    it('keeps the tracked task in the header after switching organization', async () => {
        mockApi({ tasks: TASKS, tracking: trackingSnapshot() });

        render(<TimerScreen email="member@example.com" />);

        fireEvent.keyDown(await screen.findByRole('button', { name: /CountingWorks/ }), {
            key: 'ArrowDown'
        });
        fireEvent.click(await screen.findByRole('menuitem', { name: /Atlas Labs/ }));

        expect(await screen.findByRole('button', { name: /pause timer/i })).toBeInTheDocument();
        expect(within(screen.getByRole('banner')).getByText('Mobile App')).toBeInTheDocument();
    });

    it('surfaces a rejected command instead of changing the displayed state', async () => {
        render(<TimerScreen email="member@example.com" />);

        window.api.tracking.start = vi
            .fn()
            .mockResolvedValue({ ok: false, error: { code: 'already_tracking' } });

        fireEvent.click(await screen.findByRole('button', { name: 'Offline sync' }));
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));

        expect(await screen.findByText(/already tracking/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /start timer/i })).toBeInTheDocument();
    });
});

describe('TimerScreen elapsed display', () => {
    beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        mockApi({ tasks: TASKS });
    });

    afterEach(() => {
        vi.useRealTimers();
        cleanup();
        delete window.api;
    });

    function elapsed() {
        return within(screen.getByRole('banner')).getByText(/^\d{2}:\d{2}:\d{2}$/).textContent;
    }

    it('advances while the session runs', async () => {
        window.api.tracking.start = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({ runningSince: Date.now() })
        });

        render(<TimerScreen email="member@example.com" />);

        fireEvent.click(await screen.findByRole('button', { name: 'Offline sync' }));
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));
        await screen.findByRole('button', { name: /pause timer/i });

        expect(elapsed()).toBe('00:00:00');

        await act(async () => {
            await vi.advanceTimersByTimeAsync(3000);
        });

        expect(elapsed()).toBe('00:00:03');
    });

    it('resets to zero on stop, even if a tick was in flight', async () => {
        window.api.tracking.start = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({ runningSince: Date.now() })
        });

        render(<TimerScreen email="member@example.com" />);

        fireEvent.click(await screen.findByRole('button', { name: 'Offline sync' }));
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));
        await screen.findByRole('button', { name: /pause timer/i });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(5000);
        });

        expect(elapsed()).toBe('00:00:05');

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /stop timer/i }));
            await vi.advanceTimersByTimeAsync(2000);
        });

        expect(elapsed()).toBe('00:00:00');
    });

    it('freezes while the session is paused', async () => {
        window.api.tracking.start = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({ runningSince: Date.now() })
        });
        window.api.tracking.pause = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({
                status: 'paused',
                accumulatedMs: 4000,
                runningSince: null
            })
        });

        render(<TimerScreen email="member@example.com" />);

        fireEvent.click(await screen.findByRole('button', { name: 'Offline sync' }));
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));
        await screen.findByRole('button', { name: /pause timer/i });

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /pause timer/i }));
            await vi.advanceTimersByTimeAsync(0);
        });

        expect(elapsed()).toBe('00:00:04');

        await act(async () => {
            await vi.advanceTimersByTimeAsync(10_000);
        });

        expect(elapsed()).toBe('00:00:04');
    });
});
