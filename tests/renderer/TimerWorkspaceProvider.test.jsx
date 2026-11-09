import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import { WithKeyboardShortcuts, WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];

function trackingSnapshot(overrides = {}) {
    return {
        sessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'acme',
        task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        durationMs: 0,
        runningSince: null,
        syncState: 'synced',
        dailyBaselineMs: 0,
        ...overrides
    };
}

let trackingStateCallback;
let timeDataCallback;
const unsubscribeTimeData = vi.fn();

function mockApi({
    tracking = null,
    tasksList,
    localOverlay,
    setPinned,
    createTask,
    start,
    listEvents,
    createEventTask
} = {}) {
    window.api = {
        calendar: {
            listEvents:
                listEvents ?? vi.fn().mockResolvedValue({ ok: true, connected: true, events: [] }),
            createEventTask: createEventTask ?? vi.fn().mockReturnValue(new Promise(() => {}))
        },
        webApp: { openIntegrations: vi.fn().mockResolvedValue({ ok: true }) },
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: {
            list: tasksList ?? vi.fn().mockResolvedValue({ ok: true, tasks: [] }),
            localOverlay: localOverlay ?? vi.fn().mockResolvedValue([]),
            setPinned: setPinned ?? vi.fn().mockReturnValue(new Promise(() => {})),
            create: createTask ?? vi.fn().mockReturnValue(new Promise(() => {}))
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking }),
            start: start ?? vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            resume: vi.fn().mockResolvedValue({ ok: true, tracking }),
            switchTask: vi.fn().mockResolvedValue({ ok: true, tracking }),
            onStateChanged: vi.fn((callback) => {
                trackingStateCallback = callback;
                return () => {};
            })
        },
        screenshot: { onCaptureWarning: vi.fn(() => () => {}) },
        timeData: {
            onChanged: vi.fn((callback) => {
                timeDataCallback = callback;
                return unsubscribeTimeData;
            })
        },
        sync: {
            getStatus: vi.fn().mockResolvedValue({
                controlQueue: 'idle',
                mediaQueue: 'idle',
                online: true,
                syncStuck: false
            }),
            onStateChanged: vi.fn(() => () => {})
        }
    };
}

function SummaryTokenProbe() {
    const { tracking } = useTimerWorkspace();

    return <span data-testid="summary-token">{tracking.summaryToken}</span>;
}

function TaskListProbe() {
    const { taskList } = useTimerWorkspace();

    return <span data-testid="task-list">{JSON.stringify(taskList.tasks)}</span>;
}

async function renderProbe(props = {}) {
    mockApi(props);

    render(
        <WithTimerWorkspace>
            <SummaryTokenProbe />
            <TaskListProbe />
        </WithTimerWorkspace>
    );

    await act(async () => {});
}

describe('TimerWorkspaceProvider summaryToken (DTT-179)', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
        trackingStateCallback = undefined;
        timeDataCallback = undefined;
        unsubscribeTimeData.mockClear();
    });

    it("bumps summaryToken on resume even though durationMs is unchanged, so Today's timeline refetches", async () => {
        await renderProbe({
            tracking: trackingSnapshot({
                status: 'paused',
                durationMs: 300_000,
                runningSince: null
            })
        });

        const tokenAfterPause = Number(screen.getByTestId('summary-token').textContent);

        await act(async () => {
            trackingStateCallback(
                trackingSnapshot({
                    status: 'running',
                    durationMs: 300_000,
                    runningSince: Date.now()
                })
            );
        });

        const tokenAfterResume = Number(screen.getByTestId('summary-token').textContent);

        expect(tokenAfterResume).toBeGreaterThan(tokenAfterPause);
    });

    it('refetches the task list when tracking switches to a different task, offline included, so the sidebar reorders (DTT-179)', async () => {
        await renderProbe({ tracking: null });

        const callsAfterMount = window.api.tasks.list.mock.calls.length;

        await act(async () => {
            trackingStateCallback(
                trackingSnapshot({
                    task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
                    syncState: 'pending'
                })
            );
        });

        expect(window.api.tasks.list.mock.calls.length).toBeGreaterThan(callsAfterMount);
    });

    it('does not refetch the task list on a pause/resume of the same session', async () => {
        await renderProbe({
            tracking: trackingSnapshot({ status: 'running', syncState: 'pending' })
        });

        const callsAfterMount = window.api.tasks.list.mock.calls.length;

        await act(async () => {
            trackingStateCallback(
                trackingSnapshot({ status: 'paused', syncState: 'pending', runningSince: null })
            );
        });

        expect(window.api.tasks.list.mock.calls.length).toBe(callsAfterMount);
    });

    it('moves a task into recently-tracked from the local overlay even when the list refetch fails offline (DTT-179)', async () => {
        const task = {
            id: 501,
            title: 'Offline sync',
            project: { id: 7, name: 'Mobile App' },
            trackedSecondsToday: 0,
            lastTrackedAt: null,
            requestedBy: null
        };

        const tasksList = vi
            .fn()
            .mockResolvedValueOnce({ ok: true, tasks: [task] })
            .mockResolvedValue({ ok: false, error: { code: 'network_error' } });
        const localOverlay = vi
            .fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([
                { taskId: 501, lastTrackedAt: '2026-09-28T09:00:00.000Z', unsyncedTodaySeconds: 42 }
            ]);

        await renderProbe({ tracking: null, tasksList, localOverlay });

        expect(JSON.parse(screen.getByTestId('task-list').textContent)[0].lastTrackedAt).toBeNull();

        await act(async () => {
            trackingStateCallback(
                trackingSnapshot({
                    task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
                    syncState: 'pending'
                })
            );
        });

        const tasksAfterSwitch = JSON.parse(screen.getByTestId('task-list').textContent);

        expect(tasksAfterSwitch[0].lastTrackedAt).toBe('2026-09-28T09:00:00.000Z');
        expect(tasksAfterSwitch[0].trackedSecondsToday).toBe(42);
    });
});

describe('TimerWorkspaceProvider live time data (DTT-164)', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
        trackingStateCallback = undefined;
        timeDataCallback = undefined;
        unsubscribeTimeData.mockClear();
    });

    function summaryToken() {
        return Number(screen.getByTestId('summary-token').textContent);
    }

    it('reloads once when a change arrives for the active organization', async () => {
        await renderProbe();
        const before = summaryToken();
        const callsBefore = window.api.tasks.list.mock.calls.length;

        await act(async () => {
            timeDataCallback({ organizationSlug: 'acme' });
        });

        expect(summaryToken()).toBe(before + 1);
        expect(window.api.tasks.list.mock.calls.length).toBe(callsBefore + 1);
    });

    it('reloads once when the change is not tied to an organization', async () => {
        await renderProbe();
        const before = summaryToken();

        await act(async () => {
            timeDataCallback({ organizationSlug: null });
        });

        expect(summaryToken()).toBe(before + 1);
    });

    it('ignores a change for an organization that is not shown', async () => {
        await renderProbe();
        const before = summaryToken();

        await act(async () => {
            timeDataCallback({ organizationSlug: 'other-org' });
        });

        expect(summaryToken()).toBe(before);
    });

    it('unsubscribes when the provider unmounts', async () => {
        await renderProbe();

        cleanup();

        expect(unsubscribeTimeData).toHaveBeenCalled();
    });
});

function NavigationProbe() {
    const { taskSelection } = useTimerWorkspace();

    return (
        <>
            <button type="button" onClick={() => taskSelection.navigateTask('down')}>
                next
            </button>
            <span data-testid="selected">
                {taskSelection.selectedItem
                    ? `${taskSelection.selectedItem.section}:${taskSelection.selectedItem.taskId}`
                    : ''}
            </span>
        </>
    );
}

describe('TimerWorkspaceProvider keyboard navigation (DTT-160)', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('walks Recently timed in recency order, regardless of project, before Projects', async () => {
        const tasks = [
            {
                id: 1,
                title: 'Older in Mobile',
                project: { id: 7, name: 'Mobile App' },
                trackedSecondsToday: 0,
                lastTrackedAt: '2026-09-22T08:00:00.000Z'
            },
            {
                id: 2,
                title: 'Middle in Atlas',
                project: { id: 9, name: 'Atlas Redesign' },
                trackedSecondsToday: 0,
                lastTrackedAt: '2026-09-22T09:00:00.000Z'
            },
            {
                id: 3,
                title: 'Newest in Mobile',
                project: { id: 7, name: 'Mobile App' },
                trackedSecondsToday: 0,
                lastTrackedAt: '2026-09-22T10:00:00.000Z'
            }
        ];
        mockApi({ tasksList: vi.fn().mockResolvedValue({ ok: true, tasks }) });

        render(
            <WithTimerWorkspace>
                <NavigationProbe />
            </WithTimerWorkspace>
        );

        await act(async () => {});
        await act(async () => {});

        const visited = [];

        for (let step = 0; step < 4; step += 1) {
            act(() => screen.getByRole('button', { name: 'next' }).click());
            visited.push(screen.getByTestId('selected').textContent);
        }

        expect(visited).toEqual([
            'recently-timed:3',
            'recently-timed:2',
            'recently-timed:1',
            'projects:1'
        ]);
    });
});

function planTask(id, overrides = {}) {
    return {
        id,
        title: `Task ${id}`,
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0,
        lastTrackedAt: null,
        requestedBy: null,
        pinnedToday: false,
        ...overrides
    };
}

function TodayPlanProbe() {
    const { todayPlan, taskSelection, taskList } = useTimerWorkspace();
    const find = (id) => taskList.tasks.find((task) => task.id === id);

    return (
        <>
            <span data-testid="today">{todayPlan.tasks.map((task) => task.id).join(',')}</span>
            <span data-testid="pinned-count">{todayPlan.pinnedCount}</span>
            <span data-testid="total-ms">{todayPlan.totalMs}</span>
            <span data-testid="pinned-1">{String(todayPlan.isPinned(1))}</span>
            {[1, 2, 3, 4].map((id) => (
                <button key={id} type="button" onClick={() => todayPlan.togglePin(find(id))}>
                    toggle {id}
                </button>
            ))}
            <button type="button" onClick={() => taskSelection.selectTodayTask(find(2))}>
                select today 2
            </button>
            <span data-testid="selected">
                {taskSelection.selectedItem
                    ? `${taskSelection.selectedItem.section}:${taskSelection.selectedItem.taskId}`
                    : ''}
            </span>
            <button type="button" onClick={() => taskSelection.navigateTask('down')}>
                next
            </button>
        </>
    );
}

async function renderTodayPlan({ tasks, ...props }) {
    mockApi({ tasksList: vi.fn().mockResolvedValue({ ok: true, tasks }), ...props });

    render(
        <WithTimerWorkspace>
            <TodayPlanProbe />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});
}

describe('TimerWorkspaceProvider Today plan (DTT-165)', () => {
    beforeEach(() => localStorage.clear());

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.clear();
        vi.useRealTimers();
    });

    it('lists pinned tasks in the stored order, then the rest in task list order', async () => {
        const today = new Date();
        const dayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
        localStorage.setItem(
            'chronos-today-order:acme',
            JSON.stringify({ day: dayKey, taskIds: [3] })
        );

        await renderTodayPlan({
            tasks: [
                planTask(1, { pinnedToday: true }),
                planTask(2),
                planTask(3, { pinnedToday: true }),
                planTask(4, { pinnedToday: true })
            ]
        });

        expect(screen.getByTestId('today').textContent).toBe('3,1,4');
        expect(screen.getByTestId('pinned-count').textContent).toBe('3');
    });

    it("adds up today's time across pinned tasks only", async () => {
        await renderTodayPlan({
            tasks: [
                planTask(1, { pinnedToday: true, trackedSecondsToday: 3600 }),
                planTask(2, { trackedSecondsToday: 600 }),
                planTask(3, { pinnedToday: true, trackedSecondsToday: 120 })
            ]
        });

        expect(screen.getByTestId('total-ms').textContent).toBe(String(3_720_000));
    });

    it('pins at the bottom of Today right away and asks Chronos to save it', async () => {
        await renderTodayPlan({
            tasks: [planTask(1), planTask(2, { pinnedToday: true })]
        });

        act(() => screen.getByRole('button', { name: 'toggle 1' }).click());

        expect(screen.getByTestId('today').textContent).toBe('2,1');
        expect(screen.getByTestId('pinned-1').textContent).toBe('true');
        expect(window.api.tasks.setPinned).toHaveBeenCalledWith('acme', 1, true);
    });

    it('selects a Today row in its own section and switches tracking like any other row', async () => {
        await renderTodayPlan({
            tasks: [planTask(1), planTask(2, { pinnedToday: true })],
            tracking: trackingSnapshot({
                task: { id: 1, title: 'Task 1', projectName: 'Mobile App' }
            })
        });

        act(() => screen.getByRole('button', { name: 'select today 2' }).click());

        expect(screen.getByTestId('selected').textContent).toBe('today:2');
        expect(window.api.tracking.switchTask).toHaveBeenCalledWith(
            expect.objectContaining({ organizationSlug: 'acme', taskId: 2 })
        );
    });

    it('walks Today before Recently timed and Projects', async () => {
        await renderTodayPlan({
            tasks: [
                planTask(1, { lastTrackedAt: '2026-09-22T10:00:00.000Z' }),
                planTask(2, { pinnedToday: true })
            ]
        });

        const visited = [];

        for (let step = 0; step < 4; step += 1) {
            act(() => screen.getByRole('button', { name: 'next' }).click());
            visited.push(screen.getByTestId('selected').textContent);
        }

        expect(visited).toEqual(['today:2', 'recently-timed:1', 'projects:1', 'projects:2']);
    });
});

describe('TimerWorkspaceProvider unpinning (DTT-165)', () => {
    beforeEach(() => localStorage.clear());

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.clear();
    });

    it('removes a pinned task from Today and asks Chronos to unpin it', async () => {
        await renderTodayPlan({
            tasks: [planTask(1, { pinnedToday: true }), planTask(2, { pinnedToday: true })]
        });

        act(() => screen.getByRole('button', { name: 'toggle 1' }).click());

        expect(screen.getByTestId('today').textContent).toBe('2');
        expect(window.api.tasks.setPinned).toHaveBeenCalledWith('acme', 1, false);
    });

    it('builds Recently timed from the tasks that are not pinned', async () => {
        await renderTodayPlan({
            tasks: [
                planTask(1, { pinnedToday: true, lastTrackedAt: '2026-09-22T10:00:00.000Z' }),
                planTask(2, { lastTrackedAt: '2026-09-22T09:00:00.000Z' })
            ]
        });

        const visited = [];

        for (let step = 0; step < 2; step += 1) {
            act(() => screen.getByRole('button', { name: 'next' }).click());
            visited.push(screen.getByTestId('selected').textContent);
        }

        expect(visited).toEqual(['today:1', 'recently-timed:2']);
    });
});

describe('TimerWorkspaceProvider play never pins (DTT-165)', () => {
    beforeEach(() => localStorage.clear());

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.clear();
    });

    it('switching to a task that is not pinned leaves Today alone', async () => {
        await renderTodayPlan({
            tasks: [planTask(1, { pinnedToday: true }), planTask(2)],
            tracking: trackingSnapshot({
                task: { id: 1, title: 'Task 1', projectName: 'Mobile App' }
            })
        });

        act(() => screen.getByRole('button', { name: 'select today 2' }).click());

        expect(window.api.tracking.switchTask).toHaveBeenCalled();
        expect(window.api.tasks.setPinned).not.toHaveBeenCalled();
        expect(screen.getByTestId('today').textContent).toBe('1');
    });

    it('a new tracking session on a task that is not pinned leaves Today alone', async () => {
        await renderTodayPlan({ tasks: [planTask(1, { pinnedToday: true }), planTask(2)] });

        await act(async () => {
            trackingStateCallback(
                trackingSnapshot({ task: { id: 2, title: 'Task 2', projectName: 'Mobile App' } })
            );
        });

        expect(window.api.tasks.setPinned).not.toHaveBeenCalled();
        expect(screen.getByTestId('today').textContent).toBe('1');
    });

    it('keeps a tracked pinned task in Today and out of Recently timed', async () => {
        await renderTodayPlan({
            tasks: [planTask(1, { pinnedToday: true, lastTrackedAt: '2026-09-22T10:00:00.000Z' })],
            tracking: trackingSnapshot({
                task: { id: 1, title: 'Task 1', projectName: 'Mobile App' }
            })
        });

        const visited = [];

        for (let step = 0; step < 2; step += 1) {
            act(() => screen.getByRole('button', { name: 'next' }).click());
            visited.push(screen.getByTestId('selected').textContent);
        }

        expect(screen.getByTestId('today').textContent).toBe('1');
        expect(visited).toEqual(['today:1', 'projects:1']);
    });
});

describe('TimerWorkspaceProvider daily reset (DTT-165)', () => {
    beforeEach(() => {
        localStorage.clear();
        vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
        vi.setSystemTime(new Date(2026, 9, 12, 23, 59, 50));
    });

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.clear();
        vi.useRealTimers();
    });

    it('reloads the task list after midnight so Chronos empties Today, and forgets the old order', async () => {
        localStorage.setItem(
            'chronos-today-order:acme',
            JSON.stringify({ day: '2026-10-12', taskIds: [2, 1] })
        );
        const tasksList = vi
            .fn()
            .mockResolvedValueOnce({
                ok: true,
                tasks: [planTask(1, { pinnedToday: true }), planTask(2, { pinnedToday: true })]
            })
            .mockResolvedValue({ ok: true, tasks: [planTask(1), planTask(2)] });

        mockApi({ tasksList });
        render(
            <WithTimerWorkspace>
                <TodayPlanProbe />
            </WithTimerWorkspace>
        );
        await act(async () => {});
        await act(async () => {});

        expect(screen.getByTestId('today').textContent).toBe('2,1');
        const callsBefore = tasksList.mock.calls.length;

        await act(async () => {
            vi.advanceTimersByTime(20_000);
        });
        await act(async () => {});

        expect(tasksList.mock.calls.length).toBeGreaterThan(callsBefore);
        expect(screen.getByTestId('today').textContent).toBe('');
    });
});

function NewTaskProbe() {
    const { newTask, taskList, todayPlan } = useTimerWorkspace();
    const [result, setResult] = useState('');

    return (
        <>
            <span data-testid="open">{String(newTask.open)}</span>
            <span data-testid="initial-name">{newTask.initialName}</span>
            <span data-testid="from-search">{String(newTask.fromSearch)}</span>
            <span data-testid="search">{taskList.search}</span>
            <span data-testid="no-matches">{String(taskList.noMatches)}</span>
            <span data-testid="today">{todayPlan.tasks.map((task) => task.id).join(',')}</span>
            <span data-testid="result">{result}</span>
            <button type="button" onClick={() => newTask.openNewTask()}>
                open
            </button>
            <button type="button" onClick={() => newTask.openNewTask('zzz', true)}>
                open from search
            </button>
            <button type="button" onClick={() => newTask.close()}>
                close
            </button>
            <button type="button" onClick={() => taskList.onSearchChange('zzz')}>
                search zzz
            </button>
            <button type="button" onClick={() => taskList.onSearchChange('Task 1')}>
                search task 1
            </button>
            <button
                type="button"
                onClick={async () => {
                    const outcome = await newTask.create({
                        title: 'New one',
                        projectId: 7
                    });
                    setResult(outcome.ok ? 'ok' : outcome.error.code);
                }}
            >
                create
            </button>
        </>
    );
}

async function renderNewTask(props = {}) {
    mockApi({
        tasksList: vi.fn().mockResolvedValue({
            ok: true,
            tasks: [planTask(1, { pinnedToday: true }), planTask(2)]
        }),
        ...props
    });

    render(
        <WithTimerWorkspace>
            <NewTaskProbe />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});
}

describe('TimerWorkspaceProvider new task (DTT-167)', () => {
    beforeEach(() => localStorage.clear());

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.clear();
    });

    it('opens empty from Today, or pre-filled from a search', async () => {
        await renderNewTask();

        act(() => screen.getByRole('button', { name: 'open' }).click());

        expect(screen.getByTestId('open').textContent).toBe('true');
        expect(screen.getByTestId('initial-name').textContent).toBe('');
        expect(screen.getByTestId('from-search').textContent).toBe('false');

        act(() => screen.getByRole('button', { name: 'close' }).click());
        act(() => screen.getByRole('button', { name: 'open from search' }).click());

        expect(screen.getByTestId('initial-name').textContent).toBe('zzz');
        expect(screen.getByTestId('from-search').textContent).toBe('true');
    });

    it('closing keeps the search text', async () => {
        await renderNewTask();

        act(() => screen.getByRole('button', { name: 'search zzz' }).click());
        act(() => screen.getByRole('button', { name: 'open from search' }).click());
        act(() => screen.getByRole('button', { name: 'close' }).click());

        expect(screen.getByTestId('open').textContent).toBe('false');
        expect(screen.getByTestId('search').textContent).toBe('zzz');
    });

    it('adds a created task to the bottom of Today, saves the order and closes', async () => {
        const createTask = vi.fn().mockResolvedValue({
            ok: true,
            task: planTask(9, { title: 'New one', pinnedToday: true })
        });
        await renderNewTask({ createTask });

        act(() => screen.getByRole('button', { name: 'open' }).click());
        await act(async () => screen.getByRole('button', { name: 'create' }).click());

        expect(createTask).toHaveBeenCalledWith('acme', {
            title: 'New one',
            projectId: 7
        });
        expect(screen.getByTestId('result').textContent).toBe('ok');
        expect(screen.getByTestId('today').textContent).toBe('1,9');
        expect(screen.getByTestId('open').textContent).toBe('false');
        expect(JSON.parse(localStorage.getItem('chronos-today-order:acme')).taskIds).toEqual([
            1, 9
        ]);
    });

    it('clears the search after creating from a search', async () => {
        const createTask = vi.fn().mockResolvedValue({
            ok: true,
            task: planTask(9, { title: 'zzz', pinnedToday: true })
        });
        await renderNewTask({ createTask });

        act(() => screen.getByRole('button', { name: 'search zzz' }).click());
        act(() => screen.getByRole('button', { name: 'open from search' }).click());
        await act(async () => screen.getByRole('button', { name: 'create' }).click());

        expect(screen.getByTestId('search').textContent).toBe('');
    });

    it('keeps the search after creating from Today', async () => {
        const createTask = vi.fn().mockResolvedValue({
            ok: true,
            task: planTask(9, { pinnedToday: true })
        });
        await renderNewTask({ createTask });

        act(() => screen.getByRole('button', { name: 'search zzz' }).click());
        act(() => screen.getByRole('button', { name: 'open' }).click());
        await act(async () => screen.getByRole('button', { name: 'create' }).click());

        expect(screen.getByTestId('search').textContent).toBe('zzz');
    });

    it('stays open and adds nothing when creating fails', async () => {
        const createTask = vi.fn().mockResolvedValue({
            ok: false,
            error: { code: 'network_error' }
        });
        await renderNewTask({ createTask });

        act(() => screen.getByRole('button', { name: 'open' }).click());
        await act(async () => screen.getByRole('button', { name: 'create' }).click());

        expect(screen.getByTestId('result').textContent).toBe('network_error');
        expect(screen.getByTestId('open').textContent).toBe('true');
        expect(screen.getByTestId('today').textContent).toBe('1');
    });

    it('reports a failure when the bridge call rejects', async () => {
        const createTask = vi.fn().mockRejectedValue(new Error('bridge down'));
        await renderNewTask({ createTask });

        act(() => screen.getByRole('button', { name: 'open' }).click());
        await act(async () => screen.getByRole('button', { name: 'create' }).click());

        expect(screen.getByTestId('result').textContent).toBe('unknown_error');
        expect(screen.getByTestId('open').textContent).toBe('true');
    });

    it('knows when a search matches no task', async () => {
        await renderNewTask();

        expect(screen.getByTestId('no-matches').textContent).toBe('false');

        act(() => screen.getByRole('button', { name: 'search zzz' }).click());
        expect(screen.getByTestId('no-matches').textContent).toBe('true');

        act(() => screen.getByRole('button', { name: 'search task 1' }).click());
        expect(screen.getByTestId('no-matches').textContent).toBe('false');
    });

    it('closes the window when the organization changes', async () => {
        let switchOrganization;
        function SwitchProbe() {
            switchOrganization = useOrganizations().setActiveOrganizationId;
            return null;
        }

        mockApi({
            tasksList: vi.fn().mockResolvedValue({ ok: true, tasks: [planTask(1)] })
        });
        window.api.organizations.list = vi.fn().mockResolvedValue({
            ok: true,
            organizations: [
                ...ORGANIZATIONS,
                { id: 2, slug: 'other', name: 'Other', isCurrent: false }
            ]
        });
        window.api.organizations.setActive = vi.fn();
        render(
            <WithTimerWorkspace>
                <NewTaskProbe />
                <SwitchProbe />
            </WithTimerWorkspace>
        );
        await act(async () => {});
        await act(async () => {});

        act(() => screen.getByRole('button', { name: 'open' }).click());
        expect(screen.getByTestId('open').textContent).toBe('true');

        await act(async () => switchOrganization(2));

        expect(screen.getByTestId('open').textContent).toBe('false');
    });
});

function OneClickProbe() {
    const { taskSelection, taskList } = useTimerWorkspace();
    const find = (id) => taskList.tasks.find((task) => task.id === id);

    return (
        <>
            <button type="button" onClick={() => taskSelection.selectTodayTask(find(1))}>
                today 1
            </button>
            <button type="button" onClick={() => taskSelection.selectRecentlyTimedTask(find(2))}>
                recent 2
            </button>
            <button type="button" onClick={() => taskSelection.selectTask(find(3))}>
                project 3
            </button>
        </>
    );
}

async function renderOneClick(props = {}) {
    mockApi({
        tasksList: vi.fn().mockResolvedValue({
            ok: true,
            tasks: [
                planTask(1, { pinnedToday: true }),
                planTask(2, { lastTrackedAt: '2026-09-22T10:00:00.000Z' }),
                planTask(3)
            ]
        }),
        ...props
    });

    render(
        <WithTimerWorkspace>
            <OneClickProbe />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});
}

describe('TimerWorkspaceProvider one-click start (DTT-204)', () => {
    beforeEach(() => localStorage.clear());

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.clear();
    });

    it.each([
        ['today 1', 1],
        ['recent 2', 2],
        ['project 3', 3]
    ])('starts tracking when %s is clicked with no session', async (button, taskId) => {
        await renderOneClick();

        await act(async () => screen.getByRole('button', { name: button }).click());

        expect(window.api.tracking.start).toHaveBeenCalledWith({
            organizationSlug: 'acme',
            taskId,
            taskTitle: `Task ${taskId}`,
            projectName: 'Mobile App'
        });
        expect(window.api.tracking.switchTask).not.toHaveBeenCalled();
    });

    it('switches from a paused session instead of starting a new one', async () => {
        await renderOneClick({
            tracking: trackingSnapshot({
                status: 'paused',
                task: { id: 1, title: 'Task 1', projectName: 'Mobile App' }
            })
        });

        act(() => screen.getByRole('button', { name: 'project 3' }).click());

        expect(window.api.tracking.switchTask).toHaveBeenCalledWith(
            expect.objectContaining({ organizationSlug: 'acme', taskId: 3 })
        );
        expect(window.api.tracking.start).not.toHaveBeenCalled();
    });

    it('leaves the tracked task alone when it is clicked again', async () => {
        await renderOneClick({
            tracking: trackingSnapshot({
                task: { id: 3, title: 'Task 3', projectName: 'Mobile App' }
            })
        });

        await act(async () => screen.getByRole('button', { name: 'project 3' }).click());

        expect(window.api.tracking.start).not.toHaveBeenCalled();
        expect(window.api.tracking.switchTask).not.toHaveBeenCalled();
    });

    it('starts once when clicked again before the first start finishes', async () => {
        let finish;
        await renderOneClick({
            start: vi.fn(
                () =>
                    new Promise((resolve) => {
                        finish = resolve;
                    })
            )
        });

        act(() => screen.getByRole('button', { name: 'project 3' }).click());
        act(() => screen.getByRole('button', { name: 'project 3' }).click());
        act(() => screen.getByRole('button', { name: 'today 1' }).click());

        expect(window.api.tracking.start).toHaveBeenCalledTimes(1);

        await act(async () => finish({ ok: false, error: { code: 'unknown_error' } }));
        await act(async () => screen.getByRole('button', { name: 'today 1' }).click());

        expect(window.api.tracking.start).toHaveBeenCalledTimes(2);
    });
});

const TASK = {
    id: 501,
    title: 'Offline sync',
    project: { id: 7, name: 'Mobile App' },
    trackedSecondsToday: 0,
    lastTrackedAt: null,
    requestedBy: null
};

const OTHER_TASK = { ...TASK, id: 502, title: 'Retry queue' };

function SelectionProbe() {
    const { taskSelection } = useTimerWorkspace();

    return (
        <>
            <button type="button" onClick={() => taskSelection.selectTask(TASK)}>
                project-task
            </button>
            <button type="button" onClick={() => taskSelection.selectRecentlyTimedTask(TASK)}>
                recent-task
            </button>
            <button type="button" onClick={() => taskSelection.selectTask(OTHER_TASK)}>
                other-task
            </button>
        </>
    );
}

async function renderSelection(tracking) {
    mockApi({ tracking });

    render(
        <WithTimerWorkspace>
            <SelectionProbe />
        </WithTimerWorkspace>
    );

    await act(async () => {});
}

async function click(name) {
    await act(async () => {
        screen.getByRole('button', { name }).click();
    });
}

describe('TimerWorkspaceProvider sidebar resume (DTT-187)', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
        trackingStateCallback = undefined;
    });

    it.each(['project-task', 'recent-task'])(
        'resumes the paused tracked task when it is clicked in %s',
        async (name) => {
            await renderSelection(trackingSnapshot({ status: 'paused' }));

            await click(name);

            expect(window.api.tracking.resume).toHaveBeenCalledTimes(1);
            expect(window.api.tracking.switchTask).not.toHaveBeenCalled();
        }
    );

    it('leaves a running tracked task alone when it is clicked', async () => {
        await renderSelection(trackingSnapshot({ status: 'running', runningSince: Date.now() }));

        await click('project-task');

        expect(window.api.tracking.resume).not.toHaveBeenCalled();
        expect(window.api.tracking.switchTask).not.toHaveBeenCalled();
    });

    it('still switches when another task is clicked while paused', async () => {
        await renderSelection(trackingSnapshot({ status: 'paused' }));

        await click('other-task');

        expect(window.api.tracking.switchTask).toHaveBeenCalledWith({
            organizationSlug: 'acme',
            taskId: 502,
            taskTitle: 'Retry queue',
            projectName: 'Mobile App'
        });
        expect(window.api.tracking.resume).not.toHaveBeenCalled();
    });
});

const CALENDAR_EVENTS = [
    {
        id: 'a1',
        name: 'Sprint planning',
        startsAt: '2026-11-06T15:30:00.000Z',
        endsAt: '2026-11-06T16:30:00.000Z'
    },
    {
        id: 'b2',
        name: 'Client check-in',
        startsAt: '2026-11-07T09:00:00.000Z',
        endsAt: '2026-11-07T09:30:00.000Z'
    }
];

function CalendarProbe() {
    const { calendar, taskSelection } = useTimerWorkspace();
    const { selectedItem } = taskSelection;

    return (
        <>
            <span data-testid="calendar-status">{calendar.status}</span>
            <span data-testid="calendar-rows">
                {calendar.rows.map((row) => row.rowId).join(',')}
            </span>
            <button type="button" onClick={() => calendar.openIntegrations()}>
                connect
            </button>
            <span data-testid="selected">
                {selectedItem ? `${selectedItem.section}:${selectedItem.taskId}` : ''}
            </span>
            <button type="button" onClick={() => taskSelection.navigateTask('down')}>
                next
            </button>
        </>
    );
}

async function renderCalendar(props = {}) {
    mockApi({
        listEvents: vi
            .fn()
            .mockResolvedValue({ ok: true, connected: true, events: CALENDAR_EVENTS }),
        ...props
    });

    render(
        <WithTimerWorkspace>
            <CalendarProbe />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});
}

describe('TimerWorkspaceProvider calendar (DTT-178)', () => {
    beforeEach(() => localStorage.clear());

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.clear();
    });

    it('exposes the calendar events as rows', async () => {
        await renderCalendar();

        expect(screen.getByTestId('calendar-status').textContent).toBe('ready');
        expect(screen.getByTestId('calendar-rows').textContent).toBe('calendar:a1,calendar:b2');
    });

    it('opens the Integrations page of the active organization', async () => {
        await renderCalendar();

        act(() => screen.getByRole('button', { name: 'connect' }).click());

        expect(window.api.webApp.openIntegrations).toHaveBeenCalledWith('acme');
    });

    it('starts a selected calendar row with Enter', async () => {
        mockApi({
            listEvents: vi
                .fn()
                .mockResolvedValue({ ok: true, connected: true, events: CALENDAR_EVENTS })
        });

        render(
            <WithTimerWorkspace>
                <WithKeyboardShortcuts>
                    <CalendarProbe />
                </WithKeyboardShortcuts>
            </WithTimerWorkspace>
        );
        await act(async () => {});
        await act(async () => {});

        fireEvent.keyDown(window, { key: 'ArrowDown' });
        expect(screen.getByTestId('selected').textContent).toBe('calendar:calendar:a1');

        await act(async () => fireEvent.keyDown(window, { key: 'Enter' }));

        expect(window.api.calendar.createEventTask).toHaveBeenCalledWith('acme', 'a1');
    });

    it('walks the calendar rows after Projects', async () => {
        await renderCalendar({
            tasksList: vi.fn().mockResolvedValue({ ok: true, tasks: [planTask(1)] })
        });

        const visited = [];

        for (let step = 0; step < 4; step += 1) {
            act(() => screen.getByRole('button', { name: 'next' }).click());
            visited.push(screen.getByTestId('selected').textContent);
        }

        expect(visited).toEqual([
            'projects:1',
            'calendar:calendar:a1',
            'calendar:calendar:b2',
            'projects:1'
        ]);
    });
});

function eventTask(id, eventId) {
    return planTask(id, {
        title: 'Sprint planning',
        project: { id: 57, name: 'Google Calendar' },
        calendarEventId: eventId
    });
}

function CalendarDragProbe() {
    const { calendar, todayPlan, taskList } = useTimerWorkspace();
    const find = (id) => taskList.tasks.find((task) => task.id === id);

    return (
        <>
            <span data-testid="today">{todayPlan.tasks.map((task) => task.id).join(',')}</span>
            <button type="button" onClick={() => todayPlan.drag.startTask(calendar.rows[0].task)}>
                drag event
            </button>
            <button type="button" onClick={() => todayPlan.drag.hoverTask(find(2), 'before')}>
                hover 2
            </button>
            <button type="button" onClick={() => todayPlan.drag.drop()}>
                drop
            </button>
        </>
    );
}

describe('TimerWorkspaceProvider calendar drag (DTT-178)', () => {
    beforeEach(() => localStorage.clear());

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.clear();
    });

    it('pins an event dropped on Today at the drop position', async () => {
        const setPinned = vi.fn().mockReturnValue(new Promise(() => {}));
        mockApi({
            tasksList: vi.fn().mockResolvedValue({
                ok: true,
                tasks: [planTask(1, { pinnedToday: true }), planTask(2, { pinnedToday: true })]
            }),
            listEvents: vi
                .fn()
                .mockResolvedValue({ ok: true, connected: true, events: CALENDAR_EVENTS }),
            createEventTask: vi.fn().mockResolvedValue({ ok: true, task: eventTask(812, 'a1') }),
            setPinned
        });

        render(
            <WithTimerWorkspace>
                <CalendarDragProbe />
            </WithTimerWorkspace>
        );
        await act(async () => {});
        await act(async () => {});

        act(() => screen.getByRole('button', { name: 'drag event' }).click());
        act(() => screen.getByRole('button', { name: 'hover 2' }).click());
        await act(async () => screen.getByRole('button', { name: 'drop' }).click());

        expect(window.api.calendar.createEventTask).toHaveBeenCalledWith('acme', 'a1');
        expect(setPinned).toHaveBeenCalledWith('acme', 812, true);
        expect(screen.getByTestId('today').textContent).toBe('1,812,2');
        expect(JSON.parse(localStorage.getItem('chronos-today-order:acme')).taskIds).toEqual([
            1, 812, 2
        ]);
    });
});

function SearchProbe() {
    const { taskList } = useTimerWorkspace();

    return (
        <>
            <span data-testid="no-matches">{String(taskList.noMatches)}</span>
            {['zzz', 'sprint', 'offline'].map((term) => (
                <button key={term} type="button" onClick={() => taskList.onSearchChange(term)}>
                    search {term}
                </button>
            ))}
        </>
    );
}

async function renderSearch(props) {
    mockApi(props);

    render(
        <WithTimerWorkspace>
            <SearchProbe />
        </WithTimerWorkspace>
    );
    await act(async () => {});
    await act(async () => {});
}

describe('TimerWorkspaceProvider calendar search (DTT-178)', () => {
    beforeEach(() => localStorage.clear());

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.clear();
    });

    it('counts a matching calendar event as a result', async () => {
        await renderSearch({
            tasksList: vi.fn().mockResolvedValue({ ok: true, tasks: [planTask(1)] }),
            listEvents: vi
                .fn()
                .mockResolvedValue({ ok: true, connected: true, events: CALENDAR_EVENTS })
        });

        act(() => screen.getByRole('button', { name: 'search sprint' }).click());
        expect(screen.getByTestId('no-matches').textContent).toBe('false');

        act(() => screen.getByRole('button', { name: 'search zzz' }).click());
        expect(screen.getByTestId('no-matches').textContent).toBe('true');
    });

    it('counts a pinned event task in Today as a result', async () => {
        await renderSearch({
            tasksList: vi.fn().mockResolvedValue({
                ok: true,
                tasks: [planTask(1), { ...eventTask(812, 'a1'), pinnedToday: true }]
            }),
            listEvents: vi
                .fn()
                .mockResolvedValue({ ok: true, connected: true, events: CALENDAR_EVENTS })
        });

        act(() => screen.getByRole('button', { name: 'search sprint' }).click());

        expect(screen.getByTestId('no-matches').textContent).toBe('false');
    });
});
