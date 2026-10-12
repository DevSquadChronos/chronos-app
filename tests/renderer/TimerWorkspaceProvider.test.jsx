import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { WithTimerWorkspace } from './test-utils/providers';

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

function mockApi({ tracking = null, tasksList, localOverlay } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: {
            list: tasksList ?? vi.fn().mockResolvedValue({ ok: true, tasks: [] }),
            localOverlay: localOverlay ?? vi.fn().mockResolvedValue([])
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking }),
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

    it('only selects when nothing is tracked', async () => {
        await renderSelection(null);

        await click('project-task');

        expect(window.api.tracking.resume).not.toHaveBeenCalled();
        expect(window.api.tracking.switchTask).not.toHaveBeenCalled();
    });
});
