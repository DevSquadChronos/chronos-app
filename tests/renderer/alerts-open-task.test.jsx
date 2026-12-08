import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];

const TASK = {
    id: 501,
    title: 'Offline sync',
    project: { id: 11, name: 'Mobile App' },
    trackedSecondsToday: 0,
    lastTrackedAt: '2026-09-04T12:00:00.000Z',
    pinnedToday: false
};

function trackingSnapshot(overrides = {}) {
    return {
        sessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'acme',
        task: { id: 999, title: 'Something else', projectName: 'Other' },
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        durationMs: 0,
        runningSince: Date.now(),
        syncState: 'synced',
        dailyBaselineMs: 0,
        ...overrides
    };
}

let openTaskCallback;
const setActive = vi.fn().mockResolvedValue({ ok: true });

function mockApi({ tracking = null } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS }),
            setActive
        },
        tasks: {
            list: vi.fn().mockResolvedValue({ ok: true, tasks: [TASK] }),
            localOverlay: vi.fn().mockResolvedValue([]),
            setPinned: vi.fn().mockReturnValue(new Promise(() => {})),
            create: vi.fn().mockReturnValue(new Promise(() => {}))
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking }),
            resume: vi.fn().mockResolvedValue({ ok: true, tracking }),
            switchTask: vi.fn().mockResolvedValue({ ok: true, tracking }),
            onStateChanged: vi.fn(() => () => {})
        },
        screenshot: { onCaptureWarning: vi.fn(() => () => {}) },
        timeData: { onChanged: vi.fn(() => () => {}) },
        alerts: {
            onOpenTask: vi.fn((callback) => {
                openTaskCallback = callback;

                return () => {};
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

function SelectionProbe() {
    const { taskSelection } = useTimerWorkspace();

    return (
        <span data-testid="selected-task-id">{taskSelection.selectedItem?.taskId ?? 'none'}</span>
    );
}

async function renderProbe(props = {}) {
    mockApi(props);

    render(
        <WithTimerWorkspace>
            <SelectionProbe />
        </WithTimerWorkspace>
    );

    await act(async () => {});
}

describe('TimerWorkspaceProvider alerts open-task (DTT-214)', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
        openTaskCallback = undefined;
        setActive.mockClear();
    });

    it('selects the notified task without switching the running tracker', async () => {
        await renderProbe({ tracking: trackingSnapshot() });

        expect(screen.getByTestId('selected-task-id').textContent).toBe('none');

        await act(async () => {
            openTaskCallback({ organizationSlug: 'acme', taskId: 501 });
        });

        expect(screen.getByTestId('selected-task-id').textContent).toBe('501');
        expect(window.api.tracking.switchTask).not.toHaveBeenCalled();
    });

    it('switches the active organization when the task is in another org', async () => {
        await renderProbe({ tracking: null });

        await act(async () => {
            openTaskCallback({ organizationSlug: 'other-org', taskId: 777 });
        });

        expect(setActive).toHaveBeenCalledWith('other-org');
        expect(screen.getByTestId('selected-task-id').textContent).toBe('none');
    });
});
