import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import TimerScreen from '@/screens/TimerScreen';
import { formatDurationShort } from '@/lib/utils';

vi.mock('@/lib/utils', async (importOriginal) => {
    const actual = await importOriginal();

    return { ...actual, formatDurationShort: vi.fn(actual.formatDurationShort) };
});

const STAT_CARDS_PER_TICK = 3;

const TASKS = [
    {
        id: 501,
        title: 'Offline sync',
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0
    },
    {
        id: 502,
        title: 'Retry queue',
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0
    },
    {
        id: 503,
        title: 'Dark mode audit',
        project: { id: 9, name: 'Atlas Redesign' },
        trackedSecondsToday: 0
    },
    {
        id: 504,
        title: 'Retry backoff',
        project: { id: 9, name: 'Atlas Redesign' },
        trackedSecondsToday: 0
    }
];

const TRACKED_TODAY = TASKS.map((task) =>
    task.id === 501 ? { ...task, trackedSecondsToday: 7_980 } : task
);

const ORGANIZATIONS = [
    { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member', isCurrent: false },
    { id: 13, slug: 'orbit-works', name: 'OrbitWorks', role: 'admin', isCurrent: true }
];

function trackingSnapshot(overrides = {}) {
    return {
        sessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'orbit-works',
        task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        accumulatedMs: 0,
        runningSince: null,
        syncState: 'pending',
        ...overrides
    };
}

const SUMMARY = {
    todaySeconds: 0,
    weekSeconds: 0,
    previousWeekSeconds: 0,
    monthSeconds: 0,
    previousMonthSeconds: 0
};

function mockApi({
    organizations = ORGANIZATIONS,
    tasks = [],
    tracking = null,
    summary = SUMMARY,
    entries = []
} = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations })
        },
        timeSummary: {
            get: vi.fn().mockResolvedValue({ ok: true, summary })
        },
        timeEntries: {
            list: vi.fn().mockResolvedValue({ ok: true, entries }),
            openProject: vi.fn().mockResolvedValue(undefined)
        },
        tasks: {
            list: vi.fn().mockResolvedValue({ ok: true, tasks })
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking }),
            start: vi.fn().mockResolvedValue({ ok: true, tracking: trackingSnapshot() }),
            pause: vi.fn().mockResolvedValue({
                ok: true,
                tracking: trackingSnapshot({ status: 'paused' })
            }),
            resume: vi.fn().mockResolvedValue({ ok: true, tracking: trackingSnapshot() }),
            switchTask: vi.fn().mockResolvedValue({
                ok: true,
                tracking: trackingSnapshot({
                    task: { id: 502, title: 'Retry queue', projectName: 'Mobile App' }
                })
            }),
            onStateChanged: vi.fn().mockReturnValue(() => {})
        }
    };
}

async function pickTask(projectName, taskTitle) {
    const projectButton = await screen.findByRole('button', { name: new RegExp(projectName) });

    if (projectButton.getAttribute('aria-expanded') !== 'true') {
        fireEvent.click(projectButton);
    }

    fireEvent.click(screen.getByRole('button', { name: new RegExp(taskTitle) }));
}

describe('TimerScreen organizations', () => {
    beforeEach(() => {
        mockApi();
    });

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('exposes the task sidebar as a labeled navigation landmark', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        expect(await screen.findByRole('navigation', { name: 'Tasks' })).toBeInTheDocument();
    });

    it('opens on the organization flagged as current', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        expect(await screen.findByRole('button', { name: /OrbitWorks/ })).toBeInTheDocument();
    });

    it('hides the organization switcher when the member belongs to only one', async () => {
        mockApi({ organizations: [ORGANIZATIONS[1]], tasks: [] });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByText(/not on any project with tasks/i);

        expect(screen.queryByRole('button', { name: /OrbitWorks/ })).not.toBeInTheDocument();
    });

    it('falls back to the first organization when none is flagged current', async () => {
        mockApi({
            organizations: ORGANIZATIONS.map((organization) => ({
                ...organization,
                isCurrent: false
            }))
        });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        expect(await screen.findByRole('button', { name: /Atlas Labs/ })).toBeInTheDocument();
    });
});

describe('TimerScreen project and task panels', () => {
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

    async function pickProject(name) {
        fireEvent.click(await screen.findByRole('button', { name: new RegExp(name) }));
    }

    it('lists the projects collapsed, with no task visible until one is expanded', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        expect(await screen.findByRole('button', { name: /Mobile App/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Atlas Redesign/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    it('reveals every task of a project once it is expanded', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickProject('Mobile App');

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Retry queue' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Dark mode audit' })).not.toBeInTheDocument();
    });

    it('collapses the previously expanded project when a different one is expanded', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickProject('Mobile App');
        await pickProject('Atlas Redesign');

        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    it('expands and collapses projects as the arrow keys cross project boundaries', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByRole('button', { name: /Mobile App/ });

        fireEvent.keyDown(window, { key: 'ArrowDown' });
        expect(await screen.findByRole('button', { name: 'Offline sync' })).toBeInTheDocument();

        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });

        expect(await screen.findByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    it('moves real keyboard focus onto each task as the arrow keys navigate', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByRole('button', { name: /Mobile App/ });

        fireEvent.keyDown(window, { key: 'ArrowDown' });
        expect(screen.getByRole('button', { name: 'Offline sync' })).toHaveFocus();

        fireEvent.keyDown(window, { key: 'ArrowDown' });
        expect(screen.getByRole('button', { name: 'Retry queue' })).toHaveFocus();
    });

    it('re-expands the previous project at its last task when arrowing back up into it', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByRole('button', { name: /Mobile App/ });

        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        await screen.findByRole('button', { name: 'Dark mode audit' });

        fireEvent.keyDown(window, { key: 'ArrowUp' });

        expect(await screen.findByRole('button', { name: 'Retry queue' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Retry queue' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Dark mode audit' })).not.toBeInTheDocument();
    });

    it('wraps from the last task back to the top (recently timed) on ArrowDown', async () => {
        const recentlyTracked = TASKS.map((task) =>
            task.id === 503 ? { ...task, lastTrackedAt: '2026-09-22T09:00:00.000Z' } : task
        );
        mockApi({ tasks: recentlyTracked });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByText(/recently timed/i);

        // Sequence: Dark mode audit (recently timed) -> Offline sync -> Retry
        // queue -> Dark mode audit again (its natural spot in Atlas Redesign,
        // now that Recently Timed and Projects are no longer de-duplicated
        // against each other) -> Retry backoff.
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });

        expect(screen.getByRole('heading', { name: 'Retry backoff' })).toBeInTheDocument();

        fireEvent.keyDown(window, { key: 'ArrowDown' });

        expect(screen.getByRole('heading', { name: 'Dark mode audit' })).toBeInTheDocument();

        // By now both copies of "Dark mode audit" exist in the DOM (its
        // Projects occurrence, index 3, was visited on the way to Retry
        // backoff). Wrapping back to index 0 must focus the Recently Timed
        // copy specifically, not the Projects one.
        const [recentlyTimedCopy, projectCopy] = screen.getAllByRole('button', {
            name: 'Dark mode audit'
        });

        expect(recentlyTimedCopy).toHaveFocus();
        expect(projectCopy).not.toHaveFocus();
        expect(recentlyTimedCopy).toHaveAttribute('aria-pressed', 'true');
        expect(projectCopy).toHaveAttribute('aria-pressed', 'false');
    });

    it('still reaches the first project in its own right after recently timed fully overlaps it', async () => {
        const recentlyTracked = TASKS.map((task) =>
            task.id === 501
                ? { ...task, lastTrackedAt: '2026-09-22T08:00:00.000Z' }
                : task.id === 502
                  ? { ...task, lastTrackedAt: '2026-09-22T09:00:00.000Z' }
                  : task
        );
        mockApi({ tasks: recentlyTracked });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByText(/recently timed/i);

        // Both of Mobile App's tasks are also recently timed. Recently
        // Timed and Projects must stay independent sequences: Mobile App
        // (the first project) is still fully reachable at its own natural
        // position, and Atlas Redesign (the second project) is reached
        // right after it — neither gets skipped by the overlap.
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });

        expect(screen.getByRole('heading', { name: 'Retry queue' })).toBeInTheDocument();

        fireEvent.keyDown(window, { key: 'ArrowDown' });

        expect(screen.getByRole('heading', { name: 'Dark mode audit' })).toBeInTheDocument();
    });

    it('wraps from the top (recently timed) back to the last task on ArrowUp', async () => {
        const recentlyTracked = TASKS.map((task) =>
            task.id === 503 ? { ...task, lastTrackedAt: '2026-09-22T09:00:00.000Z' } : task
        );
        mockApi({ tasks: recentlyTracked });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByText(/recently timed/i);

        fireEvent.keyDown(window, { key: 'ArrowDown' });
        expect(screen.getByRole('heading', { name: 'Dark mode audit' })).toBeInTheDocument();

        fireEvent.keyDown(window, { key: 'ArrowUp' });

        expect(screen.getByRole('heading', { name: 'Retry backoff' })).toBeInTheDocument();
    });

    it('collapses a project again when its row is picked a second time', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickProject('Mobile App');
        await pickProject('Mobile App');

        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    it('keeps the start control unavailable until a task is picked', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickProject('Mobile App');
        expect(startButton()).toBeDisabled();

        fireEvent.click(screen.getByRole('button', { name: 'Offline sync' }));

        expect(startButton()).toBeEnabled();
    });

    it('replaces the selection when another task is picked', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickProject('Mobile App');
        fireEvent.click(screen.getByRole('button', { name: 'Offline sync' }));
        fireEvent.click(screen.getByRole('button', { name: 'Retry queue' }));

        expect(screen.getByRole('button', { name: 'Retry queue' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
        expect(screen.getByRole('button', { name: 'Offline sync' })).toHaveAttribute(
            'aria-pressed',
            'false'
        );
    });

    it('shows the selected task and its project in the header', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickProject('Atlas Redesign');
        fireEvent.click(screen.getByRole('button', { name: 'Dark mode audit' }));

        expect(screen.getByRole('heading', { name: 'Dark mode audit' })).toBeInTheDocument();
    });

    it('lists only the projects whose own name matches the search', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        const search = await screen.findByPlaceholderText(/search projects & tasks/i);

        fireEvent.change(search, { target: { value: 'mobile' } });

        expect(screen.getByRole('button', { name: /Mobile App/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Atlas Redesign/ })).not.toBeInTheDocument();
    });

    it('lists only the tasks whose own title matches the search, auto-expanded under their project', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        const search = await screen.findByPlaceholderText(/search projects & tasks/i);

        fireEvent.change(search, { target: { value: 'retry' } });

        expect(screen.getByRole('button', { name: /Retry queue/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Retry backoff/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Offline sync/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Dark mode audit/ })).not.toBeInTheDocument();
    });

    it('reveals every task of a project matched only by its name', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        const search = await screen.findByPlaceholderText(/search projects & tasks/i);

        fireEvent.change(search, { target: { value: 'mobile' } });

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Retry queue' })).toBeInTheDocument();
    });

    it('reports when nothing matches and offers to clear the search', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        const search = await screen.findByPlaceholderText(/search projects & tasks/i);

        fireEvent.change(search, { target: { value: 'nothing matches this' } });

        expect(screen.getByText(/no results match/i)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /clear search/i }));

        expect(screen.getByRole('button', { name: /Mobile App/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Atlas Redesign/ })).toBeInTheDocument();
    });

    it('picking a task from the results keeps its project expanded once the search is cleared', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        const search = await screen.findByPlaceholderText(/search projects & tasks/i);

        fireEvent.change(search, { target: { value: 'dark mode' } });
        fireEvent.click(screen.getByRole('button', { name: /Dark mode audit/ }));

        expect(startButton()).toBeEnabled();

        fireEvent.change(search, { target: { value: '' } });

        expect(screen.getByRole('button', { name: /Atlas Redesign/ })).toHaveAttribute(
            'aria-expanded',
            'true'
        );
        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
    });

    it('restores the full list when the search is cleared', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        const search = await screen.findByPlaceholderText(/search projects & tasks/i);

        fireEvent.change(search, { target: { value: 'retry' } });
        fireEvent.change(search, { target: { value: '' } });

        expect(screen.getByRole('button', { name: /Mobile App/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Atlas Redesign/ })).toBeInTheDocument();
    });

    it('leaves the search field on Escape and resumes arrow-key navigation', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByRole('button', { name: /Mobile App/ });
        const search = screen.getByPlaceholderText(/search projects & tasks/i);
        fireEvent.keyDown(window, { key: '/' });
        expect(search).toHaveFocus();

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(search).not.toHaveFocus();

        fireEvent.keyDown(window, { key: 'ArrowDown' });
        expect(screen.getByRole('heading', { name: 'Offline sync' })).toBeInTheDocument();
    });

    it('keeps the start control unavailable when the task list fails to load', async () => {
        mockApi();
        window.api.tasks.list = vi
            .fn()
            .mockResolvedValue({ ok: false, error: { code: 'network_error' } });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument();
        expect(startButton()).toBeDisabled();
    });

    it('keeps the start control unavailable when the member is on no project', async () => {
        mockApi({ tasks: [] });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        expect(await screen.findByText(/not on any project with tasks/i)).toBeInTheDocument();
        expect(startButton()).toBeDisabled();
    });

    it('fetches tasks for the active organization and clears the selection on switch', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickProject('Mobile App');
        fireEvent.click(screen.getByRole('button', { name: 'Offline sync' }));
        expect(startButton()).toBeEnabled();

        expect(window.api.tasks.list).toHaveBeenCalledWith('orbit-works');

        fireEvent.keyDown(screen.getByRole('button', { name: /OrbitWorks/ }), {
            key: 'ArrowDown'
        });
        fireEvent.click(await screen.findByRole('menuitem', { name: /Atlas Labs/ }));

        await vi.waitFor(() => expect(window.api.tasks.list).toHaveBeenCalledWith('atlas-labs'));
        expect(startButton()).toBeDisabled();
    });

    it('toggles the theme from the command palette', async () => {
        const onToggleDark = vi.fn();
        render(
            <TimerScreen
                email="member@example.com"
                name="Member Example"
                dark={false}
                onToggleDark={onToggleDark}
            />
        );

        await screen.findByRole('button', { name: /Mobile App/ });

        fireEvent.keyDown(window, { key: 'k', metaKey: true });
        fireEvent.click(await screen.findByText('Switch to dark mode'));

        expect(onToggleDark).toHaveBeenCalled();
    });

    it('collapses and expands the sidebar with Cmd/Ctrl+[', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByPlaceholderText(/search projects & tasks/i);

        fireEvent.keyDown(window, { key: '[', metaKey: true });
        expect(screen.queryByPlaceholderText(/search projects & tasks/i)).not.toBeInTheDocument();

        fireEvent.keyDown(window, { key: '[', ctrlKey: true });
        expect(screen.getByPlaceholderText(/search projects & tasks/i)).toBeInTheDocument();
    });

    it('toggles the sidebar from the command palette', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByPlaceholderText(/search projects & tasks/i);

        fireEvent.keyDown(window, { key: 'k', metaKey: true });
        fireEvent.click(await screen.findByText('Toggle sidebar'));

        expect(screen.queryByPlaceholderText(/search projects & tasks/i)).not.toBeInTheDocument();
    });

    it('opens the profile menu with "p"', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByPlaceholderText(/search projects & tasks/i);

        fireEvent.keyDown(window, { key: 'p' });

        expect(await screen.findByRole('menuitem', { name: /log out/i })).toBeInTheDocument();
    });

    it('opens the profile menu from the command palette', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByPlaceholderText(/search projects & tasks/i);

        fireEvent.keyDown(window, { key: 'k', metaKey: true });
        fireEvent.click(await screen.findByText('Open profile menu'));

        expect(await screen.findByRole('menuitem', { name: /log out/i })).toBeInTheDocument();
    });

    it('expands a collapsed sidebar and focuses search on "/"', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByPlaceholderText(/search projects & tasks/i);

        fireEvent.keyDown(window, { key: '[', metaKey: true });
        expect(screen.queryByPlaceholderText(/search projects & tasks/i)).not.toBeInTheDocument();

        fireEvent.keyDown(window, { key: '/' });

        expect(await screen.findByPlaceholderText(/search projects & tasks/i)).toHaveFocus();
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
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Offline sync');
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));

        expect(window.api.tracking.start).toHaveBeenCalledWith({
            organizationSlug: 'orbit-works',
            taskId: 501,
            taskTitle: 'Offline sync',
            projectName: 'Mobile App'
        });
    });

    it('offers no way to end the session once it is open', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Offline sync');
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));

        await screen.findByRole('button', { name: /^pause$/i });

        expect(screen.queryByRole('button', { name: /stop timer/i })).not.toBeInTheDocument();
    });

    it('adopts a session that was already open when the screen mounted', async () => {
        mockApi({ tasks: TASKS, tracking: trackingSnapshot() });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        expect(await screen.findByRole('button', { name: /^pause$/i })).toBeInTheDocument();
    });

    it('keeps the tracked task in the header after switching organization', async () => {
        mockApi({ tasks: TASKS, tracking: trackingSnapshot() });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        fireEvent.keyDown(await screen.findByRole('button', { name: /OrbitWorks/ }), {
            key: 'ArrowDown'
        });
        fireEvent.click(await screen.findByRole('menuitem', { name: /Atlas Labs/ }));

        expect(await screen.findByRole('button', { name: /^pause$/i })).toBeInTheDocument();
        expect(
            within(screen.getByRole('region', { name: /timer/i })).getByText('Mobile App')
        ).toBeInTheDocument();
    });

    it('surfaces a rejected command instead of changing the displayed state', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        window.api.tracking.start = vi
            .fn()
            .mockResolvedValue({ ok: false, error: { code: 'already_tracking' } });

        await pickTask('Mobile App', 'Offline sync');
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));

        expect(await screen.findByText(/already tracking/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /start timer/i })).toBeInTheDocument();
    });
});

describe('TimerScreen task switching', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('switches to the picked task while a session is running', async () => {
        mockApi({ tasks: TASKS, tracking: trackingSnapshot() });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Retry queue');

        expect(window.api.tracking.switchTask).toHaveBeenCalledWith({
            organizationSlug: 'orbit-works',
            taskId: 502,
            taskTitle: 'Retry queue',
            projectName: 'Mobile App'
        });
        expect(await screen.findByRole('heading', { name: 'Retry queue' })).toBeInTheDocument();
    });

    it('switches from a paused session too', async () => {
        mockApi({ tasks: TASKS, tracking: trackingSnapshot({ status: 'paused' }) });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Retry queue');

        expect(window.api.tracking.switchTask).toHaveBeenCalledTimes(1);
    });

    it('does not switch when the tracked task is picked again', async () => {
        mockApi({ tasks: TASKS, tracking: trackingSnapshot() });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Offline sync');

        expect(window.api.tracking.switchTask).not.toHaveBeenCalled();
    });

    it('does not switch tracking when navigating with the arrow keys', async () => {
        mockApi({ tasks: TASKS, tracking: trackingSnapshot() });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByRole('button', { name: /Mobile App/ });

        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });

        expect(window.api.tracking.switchTask).not.toHaveBeenCalled();
        expect(screen.getByRole('heading', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Retry queue' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
    });

    it('only selects when nothing is tracking', async () => {
        mockApi({ tasks: TASKS });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Retry queue');

        expect(window.api.tracking.switchTask).not.toHaveBeenCalled();
        expect(screen.getByRole('heading', { name: 'Retry queue' })).toBeInTheDocument();
    });

    it('starts tracking the focused task on Enter when nothing is tracking', async () => {
        mockApi({ tasks: TASKS });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByRole('button', { name: /Mobile App/ });
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'Enter' });

        expect(window.api.tracking.start).toHaveBeenCalledWith({
            organizationSlug: 'orbit-works',
            taskId: 501,
            taskTitle: 'Offline sync',
            projectName: 'Mobile App'
        });
    });

    it('switches to the focused task on Enter when a different task is already tracking', async () => {
        mockApi({ tasks: TASKS, tracking: trackingSnapshot() });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByRole('heading', { name: 'Offline sync' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'Enter' });

        expect(window.api.tracking.switchTask).toHaveBeenCalledWith({
            organizationSlug: 'orbit-works',
            taskId: 502,
            taskTitle: 'Retry queue',
            projectName: 'Mobile App'
        });
    });

    it('does nothing on Enter when the focused task is already the one tracking', async () => {
        mockApi({ tasks: TASKS, tracking: trackingSnapshot() });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByRole('heading', { name: 'Offline sync' });
        fireEvent.keyDown(window, { key: 'ArrowDown' });
        fireEvent.keyDown(window, { key: 'Enter' });

        expect(window.api.tracking.start).not.toHaveBeenCalled();
        expect(window.api.tracking.switchTask).not.toHaveBeenCalled();
    });
});

describe("TimerScreen the day's time per task", () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    function elapsed() {
        return screen.getByRole('timer').textContent;
    }

    it('shows the time a task already carries today and continues the header from it', async () => {
        mockApi({ tasks: TRACKED_TODAY });
        window.api.tracking.start = vi
            .fn()
            .mockResolvedValue({ ok: true, tracking: trackingSnapshot({ runningSince: null }) });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Offline sync');

        expect(screen.getByRole('button', { name: /Offline sync/ }).textContent).toContain(
            '2h 13m'
        );

        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));

        expect(await screen.findByRole('button', { name: /^pause$/i })).toBeInTheDocument();
        expect(elapsed()).toBe('02:13:00');
    });

    it('does not jump across a pause and a resume', async () => {
        mockApi({ tasks: TRACKED_TODAY });
        window.api.tracking.start = vi
            .fn()
            .mockResolvedValue({ ok: true, tracking: trackingSnapshot({ runningSince: null }) });
        window.api.tracking.pause = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({
                status: 'paused',
                accumulatedMs: 4_000,
                runningSince: null
            })
        });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Offline sync');
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));

        fireEvent.click(await screen.findByRole('button', { name: /^pause$/i }));

        expect(await screen.findByRole('button', { name: /^resume$/i })).toBeInTheDocument();
        expect(elapsed()).toBe('02:13:04');
    });

    it('resumes a task from the value it stopped at after switching away and back', async () => {
        mockApi({ tasks: TRACKED_TODAY });
        window.api.tracking.start = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({ accumulatedMs: 60_000, runningSince: null })
        });
        window.api.tracking.switchTask = vi
            .fn()
            .mockResolvedValueOnce({
                ok: true,
                tracking: trackingSnapshot({
                    sessionId: 'bbbbbbbb-1a2b-4c3d-9e0f-112233445566',
                    task: { id: 502, title: 'Retry queue', projectName: 'Mobile App' },
                    runningSince: null
                })
            })
            .mockResolvedValueOnce({
                ok: true,
                tracking: trackingSnapshot({
                    sessionId: 'cccccccc-1a2b-4c3d-9e0f-112233445566',
                    runningSince: null
                })
            });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Offline sync');
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));
        await screen.findByRole('button', { name: /^pause$/i });

        fireEvent.click(screen.getByRole('button', { name: /Retry queue/ }));
        await screen.findByRole('heading', { name: 'Retry queue' });
        expect(elapsed()).toBe('00:00:00');

        fireEvent.click(screen.getByRole('button', { name: /Offline sync/ }));

        await screen.findByRole('heading', { name: 'Offline sync' });
        expect(elapsed()).toBe('02:14:00');
    });

    it('keeps the time the task already carried when a session was open at mount', async () => {
        mockApi({
            tasks: TRACKED_TODAY,
            tracking: trackingSnapshot({
                status: 'paused',
                accumulatedMs: 60_000,
                runningSince: null,
                syncState: 'synced'
            })
        });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByRole('heading', { name: 'Offline sync' });
        await vi.waitFor(() => expect(elapsed()).toBe('02:13:00'));
    });

    it('reads the day totals again once the session reaches the server', async () => {
        mockApi({
            tasks: TRACKED_TODAY,
            tracking: trackingSnapshot({
                status: 'paused',
                accumulatedMs: 60_000,
                runningSince: null,
                syncState: 'pending'
            })
        });
        window.api.tasks.list = vi
            .fn()
            .mockResolvedValueOnce({ ok: true, tasks: TRACKED_TODAY })
            .mockResolvedValue({
                ok: true,
                tasks: TRACKED_TODAY.map((task) =>
                    task.id === 501 ? { ...task, trackedSecondsToday: 8_040 } : task
                )
            });
        window.api.tracking.resume = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({
                accumulatedMs: 60_000,
                runningSince: null,
                syncState: 'synced'
            })
        });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByRole('heading', { name: 'Offline sync' });
        await vi.waitFor(() => expect(elapsed()).toBe('02:13:00'));

        fireEvent.click(screen.getByRole('button', { name: /^resume$/i }));

        await vi.waitFor(() => expect(window.api.tasks.list).toHaveBeenCalledTimes(2));
        await vi.waitFor(() => expect(elapsed()).toBe('02:14:00'));
    });

    it('does not double count the open session when the list is fetched again', async () => {
        mockApi({ tasks: TRACKED_TODAY });
        window.api.tasks.list = vi
            .fn()
            .mockResolvedValueOnce({ ok: true, tasks: TRACKED_TODAY })
            .mockResolvedValue({
                ok: true,
                tasks: TRACKED_TODAY.map((task) =>
                    task.id === 501 ? { ...task, trackedSecondsToday: 8_100 } : task
                )
            });
        window.api.tracking.start = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({ accumulatedMs: 60_000, runningSince: null })
        });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Offline sync');
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));
        await screen.findByRole('button', { name: /^pause$/i });
        expect(elapsed()).toBe('02:14:00');

        fireEvent.keyDown(screen.getByRole('button', { name: /OrbitWorks/ }), {
            key: 'ArrowDown'
        });
        fireEvent.click(await screen.findByRole('menuitem', { name: /Atlas Labs/ }));

        await vi.waitFor(() => expect(window.api.tasks.list).toHaveBeenCalledTimes(2));
        await vi.waitFor(() => expect(elapsed()).toBe('02:15:00'));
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
        return screen.getByRole('timer').textContent;
    }

    it('advances while the session runs', async () => {
        window.api.tracking.start = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({ runningSince: Date.now() })
        });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Offline sync');
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));
        await screen.findByRole('button', { name: /^pause$/i });

        expect(elapsed()).toBe('00:00:00');

        await act(async () => {
            await vi.advanceTimersByTimeAsync(3000);
        });

        expect(elapsed()).toBe('00:00:03');
    });

    it('leaves the untracked rows alone while the tracked one ticks', async () => {
        window.api.tracking.start = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({ runningSince: Date.now() })
        });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Offline sync');
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));
        await screen.findByRole('button', { name: /^pause$/i });

        const untrackedRow = () => screen.getByRole('button', { name: /Retry queue/ }).textContent;
        const rowBefore = untrackedRow();
        const rendersBefore = formatDurationShort.mock.calls.length;

        await act(async () => {
            await vi.advanceTimersByTimeAsync(3000);
        });

        expect(elapsed()).toBe('00:00:03');
        expect(untrackedRow()).toBe(rowBefore);
        expect(formatDurationShort.mock.calls.length - rendersBefore).toBeLessThanOrEqual(
            STAT_CARDS_PER_TICK * 3
        );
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

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Offline sync');
        fireEvent.click(screen.getByRole('button', { name: /start timer/i }));
        await screen.findByRole('button', { name: /^pause$/i });

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /^pause$/i }));
            await vi.advanceTimersByTimeAsync(0);
        });

        expect(elapsed()).toBe('00:00:04');

        await act(async () => {
            await vi.advanceTimersByTimeAsync(10_000);
        });

        expect(elapsed()).toBe('00:00:04');
    });
});

describe('TimerScreen recently timed', () => {
    const RECENTLY_TRACKED = TASKS.map((task) =>
        task.id === 503 ? { ...task, lastTrackedAt: '2026-09-22T09:00:00.000Z' } : task
    );

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('offers a task tracked earlier without expanding its project by hand', async () => {
        mockApi({ tasks: RECENTLY_TRACKED });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        expect(await screen.findByText(/recently timed/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Dark mode audit/ })).toBeInTheDocument();
    });

    it('selects into the task picked from recently timed without expanding its copy in the project tree', async () => {
        mockApi({ tasks: RECENTLY_TRACKED });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByText(/recently timed/i);
        fireEvent.click(screen.getAllByRole('button', { name: /Dark mode audit/ })[0]);

        expect(screen.getByRole('heading', { name: 'Dark mode audit' })).toBeInTheDocument();

        const atlasRedesignButtons = screen.getAllByRole('button', { name: /^Atlas Redesign/ });

        expect(atlasRedesignButtons[0]).toHaveAttribute('aria-expanded', 'true');
        expect(atlasRedesignButtons.at(-1)).toHaveAttribute('aria-expanded', 'false');
    });

    it('scrolls only the clicked copy of a task shared with the project tree', async () => {
        mockApi({ tasks: RECENTLY_TRACKED });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByText(/recently timed/i);

        // Expand the main Projects tree's own Atlas Redesign group (its
        // accordion state is independent of Recently Timed's) so both
        // copies of "Dark mode audit" exist in the DOM before either is
        // ever selected.
        const atlasRedesignButtons = screen.getAllByRole('button', { name: /^Atlas Redesign/ });
        fireEvent.click(atlasRedesignButtons.at(-1));

        const [recentlyTimedButton, projectButton] = screen.getAllByRole('button', {
            name: 'Dark mode audit'
        });
        const recentlyTimedScroll = vi.fn();
        const projectScroll = vi.fn();
        recentlyTimedButton.scrollIntoView = recentlyTimedScroll;
        projectButton.scrollIntoView = projectScroll;

        fireEvent.click(recentlyTimedButton);

        expect(recentlyTimedScroll).toHaveBeenCalled();
        expect(projectScroll).not.toHaveBeenCalled();
        expect(recentlyTimedButton).toHaveAttribute('aria-pressed', 'true');
        expect(projectButton).toHaveAttribute('aria-pressed', 'false');
    });

    it('scrolls only the project copy when a shared task is picked from the project tree', async () => {
        mockApi({ tasks: RECENTLY_TRACKED });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByText(/recently timed/i);

        const atlasRedesignButtons = screen.getAllByRole('button', { name: /^Atlas Redesign/ });
        fireEvent.click(atlasRedesignButtons.at(-1));

        const [recentlyTimedButton, projectButton] = screen.getAllByRole('button', {
            name: 'Dark mode audit'
        });
        const recentlyTimedScroll = vi.fn();
        const projectScroll = vi.fn();
        recentlyTimedButton.scrollIntoView = recentlyTimedScroll;
        projectButton.scrollIntoView = projectScroll;

        fireEvent.click(projectButton);

        expect(projectScroll).toHaveBeenCalled();
        expect(recentlyTimedScroll).not.toHaveBeenCalled();
        expect(projectButton).toHaveAttribute('aria-pressed', 'true');
        expect(recentlyTimedButton).toHaveAttribute('aria-pressed', 'false');
    });

    it('focuses only the recently timed copy when arrow keys land on it, not the project copy', async () => {
        mockApi({ tasks: RECENTLY_TRACKED });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByText(/recently timed/i);

        // Expand the main Projects tree's own Atlas Redesign group so both
        // copies of "Dark mode audit" exist in the DOM before navigating.
        const atlasRedesignButtons = screen.getAllByRole('button', { name: /^Atlas Redesign/ });
        fireEvent.click(atlasRedesignButtons.at(-1));

        const [recentlyTimedButton, projectButton] = screen.getAllByRole('button', {
            name: 'Dark mode audit'
        });

        fireEvent.keyDown(window, { key: 'ArrowDown' });

        expect(recentlyTimedButton).toHaveFocus();
        expect(projectButton).not.toHaveFocus();
        expect(recentlyTimedButton).toHaveAttribute('aria-pressed', 'true');
        expect(projectButton).toHaveAttribute('aria-pressed', 'false');
    });

    it('stays out of the way when nothing has ever been tracked', async () => {
        mockApi({ tasks: TASKS });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByRole('button', { name: /Mobile App/ });

        expect(screen.queryByText(/recently timed/i)).not.toBeInTheDocument();
    });

    it('reaches a recently timed task before the project tree when navigating with arrow keys', async () => {
        mockApi({ tasks: RECENTLY_TRACKED });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByText(/recently timed/i);

        fireEvent.keyDown(window, { key: 'ArrowDown' });
        expect(screen.getByRole('heading', { name: 'Dark mode audit' })).toBeInTheDocument();

        fireEvent.keyDown(window, { key: 'ArrowDown' });
        expect(screen.getByRole('heading', { name: 'Offline sync' })).toBeInTheDocument();
    });

    it('hides while a search is active', async () => {
        mockApi({ tasks: RECENTLY_TRACKED });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByText(/recently timed/i);

        fireEvent.change(await screen.findByPlaceholderText(/search projects & tasks/i), {
            target: { value: 'retry' }
        });

        expect(screen.queryByText(/recently timed/i)).not.toBeInTheDocument();
    });
});

describe('TimerScreen summary cards', () => {
    beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        mockApi({ tasks: TASKS });
    });

    afterEach(() => {
        vi.useRealTimers();
        cleanup();
        delete window.api;
    });

    it('asks for the summary of the active organization', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await vi.waitFor(() =>
            expect(window.api.timeSummary.get).toHaveBeenCalledWith('orbit-works')
        );
    });

    it('counts the running session once, not twice, after it has partly synced', async () => {
        window.api.timeSummary.get = vi.fn().mockResolvedValue({
            ok: true,
            summary: { ...SUMMARY, todaySeconds: 3_900 }
        });
        window.api.tracking.getState = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({ accumulatedMs: 300_000, runningSince: Date.now() })
        });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        expect(await screen.findByText('1h 5m')).toBeInTheDocument();
        expect(screen.queryByText('1h 10m')).not.toBeInTheDocument();
    });

    it('leaves a session from another organization out of the total', async () => {
        window.api.timeSummary.get = vi.fn().mockResolvedValue({
            ok: true,
            summary: { ...SUMMARY, todaySeconds: 3_600 }
        });
        window.api.tracking.getState = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({
                organizationSlug: 'atlas-labs',
                accumulatedMs: 600_000,
                runningSince: Date.now()
            })
        });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        expect(await screen.findByText('1h 0m')).toBeInTheDocument();
    });

    it('clears the figures when the organization changes', async () => {
        window.api.timeSummary.get = vi
            .fn()
            .mockResolvedValueOnce({ ok: true, summary: { ...SUMMARY, weekSeconds: 115_920 } })
            .mockResolvedValue({ ok: true, summary: { ...SUMMARY, weekSeconds: 3_600 } });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        expect(await screen.findByText('32h 12m')).toBeInTheDocument();

        fireEvent.keyDown(await screen.findByRole('button', { name: /OrbitWorks/ }), {
            key: 'ArrowDown'
        });
        fireEvent.click(await screen.findByRole('menuitem', { name: /Atlas Labs/ }));

        await vi.waitFor(() =>
            expect(window.api.timeSummary.get).toHaveBeenCalledWith('atlas-labs')
        );
        await vi.waitFor(() => expect(screen.queryByText('32h 12m')).not.toBeInTheDocument());
    });

    it('offers a retry when the summary cannot be read', async () => {
        window.api.timeSummary.get = vi
            .fn()
            .mockResolvedValue({ ok: false, error: { code: 'network_error' } });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        const retry = await screen.findByRole('button', { name: /try again/i });
        fireEvent.click(retry);

        await vi.waitFor(() => expect(window.api.timeSummary.get).toHaveBeenCalledTimes(2));
    });

    it('keeps tracking usable when the summary is unavailable', async () => {
        window.api.timeSummary.get = vi
            .fn()
            .mockResolvedValue({ ok: false, error: { code: 'network_error' } });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await pickTask('Mobile App', 'Offline sync');

        expect(screen.getByRole('button', { name: /start timer/i })).toBeEnabled();
    });
});

describe('TimerScreen timeline', () => {
    function todayAt(hours, minutes) {
        const date = new Date();
        date.setHours(hours, minutes, 0, 0);

        return date.toISOString();
    }

    const ENTRIES = [
        {
            id: 1,
            startedAt: todayAt(7, 54),
            endedAt: todayAt(7, 58),
            trackedSeconds: 240,
            project: { id: 12, name: 'Claude Design' },
            task: { id: 907, title: 'New hours section' }
        }
    ];

    beforeEach(() => {
        mockApi({ entries: ENTRIES });
    });

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('lists the day entries under the summary cards', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        expect(await screen.findByText('New hours section')).toBeInTheDocument();
        expect(screen.getByText(/today's timeline/i)).toBeInTheDocument();
    });

    it('derives a gap row from midnight to the first stretch', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await screen.findByText('New hours section');

        expect(screen.getAllByText(/not working/i).length).toBeGreaterThan(0);
    });

    it('opens the row project in the web app when the edit control is used', async () => {
        render(<TimerScreen email="member@example.com" name="Member Example" />);

        fireEvent.click(
            await screen.findByRole('button', { name: /edit entry for new hours section/i })
        );

        expect(window.api.timeEntries.openProject).toHaveBeenCalledWith('orbit-works', 12);
    });

    it('says nothing was tracked when the day is empty', async () => {
        mockApi({ entries: [] });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        expect(await screen.findByText(/no time tracked today/i)).toBeInTheDocument();
    });
});

describe('TimerScreen summary freshness', () => {
    beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        mockApi({ tasks: TASKS });
    });

    afterEach(() => {
        vi.useRealTimers();
        cleanup();
        delete window.api;
    });

    it('re-reads the summary on every checkpoint, not just the first of a session (DTT-151)', async () => {
        let onStateChanged = () => {};

        window.api.tracking.onStateChanged = vi.fn((callback) => {
            onStateChanged = callback;
            return () => {};
        });
        window.api.tracking.getState = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({ accumulatedMs: 8_000, syncState: 'synced' })
        });
        window.api.timeSummary.get = vi
            .fn()
            .mockResolvedValueOnce({ ok: true, summary: { ...SUMMARY, todaySeconds: 272 } })
            .mockResolvedValue({ ok: true, summary: { ...SUMMARY, todaySeconds: 423 } });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await vi.waitFor(() =>
            expect(window.api.timeSummary.get).toHaveBeenCalledWith('orbit-works')
        );

        const readsAfterFirstSync = window.api.timeSummary.get.mock.calls.length;

        await act(async () => {
            onStateChanged(trackingSnapshot({ accumulatedMs: 160_000, syncState: 'synced' }));
        });

        await vi.waitFor(() =>
            expect(window.api.timeSummary.get.mock.calls.length).toBeGreaterThan(
                readsAfterFirstSync
            )
        );
    });

    it('re-reads the timeline on every checkpoint, not just the first of a session', async () => {
        let onStateChanged = () => {};

        window.api.tracking.onStateChanged = vi.fn((callback) => {
            onStateChanged = callback;
            return () => {};
        });
        window.api.tracking.getState = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({ accumulatedMs: 8_000, syncState: 'synced' })
        });

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        await vi.waitFor(() =>
            expect(window.api.timeEntries.list).toHaveBeenCalledWith('orbit-works')
        );

        const readsAfterFirstSync = window.api.timeEntries.list.mock.calls.length;

        await act(async () => {
            onStateChanged(trackingSnapshot({ accumulatedMs: 160_000, syncState: 'synced' }));
        });

        await vi.waitFor(() =>
            expect(window.api.timeEntries.list.mock.calls.length).toBeGreaterThan(
                readsAfterFirstSync
            )
        );
    });

    it('never lets the today figure fall backwards when a checkpoint lands (DTT-151)', async () => {
        let onStateChanged = () => {};

        window.api.tracking.onStateChanged = vi.fn((callback) => {
            onStateChanged = callback;
            return () => {};
        });
        window.api.tracking.getState = vi.fn().mockResolvedValue({
            ok: true,
            tracking: trackingSnapshot({ accumulatedMs: 8_000, syncState: 'synced' })
        });
        let todaySeconds = 272;

        window.api.timeSummary.get = vi.fn(() =>
            Promise.resolve({ ok: true, summary: { ...SUMMARY, todaySeconds } })
        );

        render(<TimerScreen email="member@example.com" name="Member Example" />);

        const todayCard = () =>
            [...document.querySelectorAll('[data-slot="card"]')][0]?.textContent ?? '';

        await vi.waitFor(() => expect(todayCard()).toContain('4m'));

        todaySeconds = 423;

        await act(async () => {
            onStateChanged(trackingSnapshot({ accumulatedMs: 160_000, syncState: 'synced' }));
        });

        await vi.waitFor(() => expect(todayCard()).toContain('7m'));
        expect(todayCard()).not.toContain('4m');
    });
});
