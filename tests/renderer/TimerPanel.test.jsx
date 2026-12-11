import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TimerPanel from '@/renderer/components/timer/TimerPanel';
import { WithTimerWorkspace, WithKeyboardShortcuts } from './test-utils/providers';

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

let screenshotWarningCallback;
let trackingStateCallback;

const DEFAULT_SYNC_STATUS = {
    controlQueue: 'idle',
    mediaQueue: 'idle',
    online: true,
    syncStuck: false
};

function mockApi({ tracking = null, syncStatus = DEFAULT_SYNC_STATUS, tasks = [] } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: { list: vi.fn().mockResolvedValue({ ok: true, tasks }) },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking }),
            onStateChanged: vi.fn((callback) => {
                trackingStateCallback = callback;

                return () => {};
            })
        },
        screenshot: {
            onCaptureWarning: vi.fn((callback) => {
                screenshotWarningCallback = callback;

                return () => {};
            })
        },
        sync: {
            getStatus: vi.fn().mockResolvedValue(syncStatus),
            recheck: vi.fn().mockResolvedValue(undefined),
            onStateChanged: vi.fn(() => () => {})
        }
    };
}

async function renderPanel(props = {}) {
    mockApi(props);

    const result = render(
        <WithTimerWorkspace>
            <WithKeyboardShortcuts>
                <TimerPanel />
            </WithKeyboardShortcuts>
        </WithTimerWorkspace>
    );

    await act(async () => {});

    return result;
}

describe('TimerPanel', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
        screenshotWarningCallback = undefined;
        trackingStateCallback = undefined;
    });

    it('shows the total tracked today for the task, not just the new session, on resume', async () => {
        await renderPanel({
            tracking: trackingSnapshot({
                status: 'paused',
                durationMs: 0,
                runningSince: null,
                dailyBaselineMs: 900_000
            })
        });

        expect(screen.getByRole('timer')).toHaveTextContent('00:15:00');
    });

    it('trusts the main process’s dailyBaselineMs instead of re-deriving it from trackedSecondsToday', async () => {
        await renderPanel({
            tracking: trackingSnapshot({
                status: 'running',
                durationMs: 3_363_000,
                runningSince: Date.now() - 19_000,
                dailyBaselineMs: 0
            })
        });

        expect(screen.getByRole('timer')).toHaveTextContent('00:56:22');
    });

    it('keeps the running session on top of the daily baseline after a pause, instead of reverting to it', async () => {
        await renderPanel({
            tracking: trackingSnapshot({
                status: 'running',
                durationMs: 0,
                runningSince: Date.now(),
                dailyBaselineMs: 900_000
            })
        });

        expect(screen.getByRole('timer')).toHaveTextContent('00:15:00');

        await act(async () => {
            trackingStateCallback(
                trackingSnapshot({
                    status: 'paused',
                    durationMs: 300_000,
                    runningSince: null,
                    dailyBaselineMs: 900_000
                })
            );
        });

        expect(screen.getByRole('timer')).toHaveTextContent('00:20:00');
    });

    it('warns when the session has not reached the server', async () => {
        await renderPanel({ tracking: trackingSnapshot({ syncState: 'failed' }) });

        expect(screen.getByText(/not saved to the server yet/i)).toBeInTheDocument();
    });

    it('says so plainly when the server has refused the session for good', async () => {
        await renderPanel({ tracking: trackingSnapshot({ syncState: 'rejected' }) });

        expect(screen.getByText(/the server refused this session/i)).toBeInTheDocument();
        expect(screen.queryByText(/not saved to the server yet/i)).not.toBeInTheDocument();
    });

    it('shows a warning when screenshot capture fails', async () => {
        await renderPanel({ tracking: trackingSnapshot() });

        act(() => screenshotWarningCallback({}));

        expect(screen.getByText(/screenshots have stopped working/i)).toBeInTheDocument();
    });

    it('prioritizes the tracking error over a screenshot warning', async () => {
        await renderPanel({ tracking: trackingSnapshot({ syncState: 'rejected' }) });

        act(() => screenshotWarningCallback({}));

        expect(screen.getByText(/the server refused this session/i)).toBeInTheDocument();
        expect(screen.queryByText(/screenshots have stopped working/i)).not.toBeInTheDocument();
    });

    it('reports no internet when the connectivity check has failed, regardless of queue state (DTT-103)', async () => {
        await renderPanel({
            tracking: trackingSnapshot(),
            syncStatus: {
                controlQueue: 'pending',
                mediaQueue: 'idle',
                online: false,
                syncStuck: false
            }
        });

        expect(screen.getByRole('status')).toHaveTextContent(/no internet/i);
    });

    it('reports the server as unreachable when a queue is stuck but the internet is fine (DTT-103)', async () => {
        await renderPanel({
            tracking: trackingSnapshot(),
            syncStatus: {
                controlQueue: 'pending',
                mediaQueue: 'idle',
                online: true,
                syncStuck: true
            }
        });

        expect(screen.getByRole('status')).toHaveTextContent(/can't reach the server/i);
    });

    it('forces an immediate connectivity recheck when the OS reports the network dropped (DTT-179)', async () => {
        await renderPanel({ tracking: trackingSnapshot() });

        window.dispatchEvent(new Event('offline'));

        expect(window.api.sync.recheck).toHaveBeenCalledTimes(1);
    });

    it('forces an immediate connectivity recheck when the OS reports the network came back (DTT-179)', async () => {
        await renderPanel({ tracking: trackingSnapshot() });

        window.dispatchEvent(new Event('online'));

        expect(window.api.sync.recheck).toHaveBeenCalledTimes(1);
    });

    it('hides the offline indicator once every queue is caught up', async () => {
        await renderPanel({ tracking: trackingSnapshot() });

        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('does not show the offline indicator while merely paused for reauth', async () => {
        await renderPanel({
            tracking: trackingSnapshot(),
            syncStatus: {
                controlQueue: 'paused',
                mediaQueue: 'paused',
                online: true,
                syncStuck: false
            }
        });

        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('shows only the offline message when offline and a queue happens to read pending (offline wins)', async () => {
        await renderPanel({
            tracking: trackingSnapshot(),
            syncStatus: {
                controlQueue: 'pending',
                mediaQueue: 'idle',
                online: false,
                syncStuck: false
            }
        });

        const status = screen.getByRole('status');
        expect(status).toHaveTextContent(/no internet/i);
        expect(status).not.toHaveTextContent(/can't reach the server/i);
    });

    const REQUESTER = { id: 9, name: 'Tracy Black', avatar: null };

    function taskWithRequester(overrides = {}) {
        return {
            id: 501,
            title: 'Offline sync',
            project: { id: 7, name: 'Mobile App' },
            trackedSecondsToday: 0,
            requestedBy: REQUESTER,
            ...overrides
        };
    }

    it('names the member who requested the tracked task', async () => {
        await renderPanel({
            tasks: [taskWithRequester()],
            tracking: trackingSnapshot()
        });

        expect(screen.getByText(/requested by/i)).toBeInTheDocument();
        expect(screen.getByText('Tracy Black')).toBeInTheDocument();
    });

    it('leaves the requester line off when nobody requested the task', async () => {
        await renderPanel({
            tasks: [taskWithRequester({ requestedBy: null })],
            tracking: trackingSnapshot()
        });

        expect(screen.queryByText(/requested by/i)).not.toBeInTheDocument();
    });

    it('names the requester of the tracked task, not another task in the list', async () => {
        await renderPanel({
            tasks: [
                taskWithRequester(),
                taskWithRequester({
                    id: 502,
                    title: 'Retry queue',
                    requestedBy: { id: 10, name: 'Someone Else', avatar: null }
                })
            ],
            tracking: trackingSnapshot()
        });

        expect(screen.getByText('Tracy Black')).toBeInTheDocument();
        expect(screen.queryByText('Someone Else')).not.toBeInTheDocument();
    });

    it('falls back to initials when the requester has no avatar', async () => {
        await renderPanel({
            tasks: [taskWithRequester()],
            tracking: trackingSnapshot()
        });

        expect(screen.getByText('TB')).toBeInTheDocument();
    });
});

describe('TimerPanel without a separate start step (DTT-204)', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('asks for a task and offers no way to start from the panel when nothing is tracking', async () => {
        await renderPanel();

        expect(screen.getByRole('heading', { name: 'No task selected' })).toBeInTheDocument();
        expect(screen.getByText('Pick a task on the left to start the timer')).toBeInTheDocument();
        expect(screen.getByText('Not tracking')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /start tracking/i })).toBeDisabled();
        expect(screen.queryByText('Ready to track')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /start timer/i })).not.toBeInTheDocument();
    });

    it('offers only Pause while a session runs', async () => {
        await renderPanel({ tracking: trackingSnapshot({ runningSince: Date.now() }) });

        expect(screen.getByText('Tracking')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /^pause$/i })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /start tracking/i })).not.toBeInTheDocument();
    });

    it('offers only Resume while a session is paused', async () => {
        await renderPanel({ tracking: trackingSnapshot({ status: 'paused' }) });

        expect(screen.getByText('Paused')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /^resume$/i })).toBeInTheDocument();
    });

    it("says the tracked task is in today's plan when it is pinned", async () => {
        await renderPanel({
            tracking: trackingSnapshot(),
            tasks: [
                {
                    id: 501,
                    title: 'Offline sync',
                    project: { id: 7, name: 'Mobile App' },
                    trackedSecondsToday: 0,
                    lastTrackedAt: null,
                    requestedBy: null,
                    pinnedToday: true
                }
            ]
        });
        await act(async () => {});

        expect(screen.getByText('Mobile App · In today’s plan')).toBeInTheDocument();
    });

    it('leaves the plan note off when the tracked task is not pinned', async () => {
        await renderPanel({ tracking: trackingSnapshot() });

        expect(screen.getByText('Mobile App')).toBeInTheDocument();
        expect(screen.queryByText(/In today’s plan/)).not.toBeInTheDocument();
    });
});
