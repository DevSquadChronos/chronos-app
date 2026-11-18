import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ToastStack from '@/renderer/components/toast/ToastStack';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { useToasts } from '@/renderer/contexts/ToastProvider';
import { WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];

const ALERT = {
    organizationSlug: 'acme',
    taskId: 42,
    taskTitle: 'Design system audit',
    kind: 'warning',
    limitSeconds: 5400,
    paused: false
};

function snapshot(status, taskId = 42) {
    return {
        sessionId: 's-1',
        organizationSlug: 'acme',
        task: { id: taskId, title: 'Design system audit', projectName: 'Website' },
        status,
        startedAt: new Date().toISOString(),
        durationMs: 0,
        runningSince: status === 'running' ? Date.now() : null,
        syncState: 'synced',
        dailyBaselineMs: 0
    };
}

let emitAlert = null;
let unsubscribe = null;

function mockApi(tracking) {
    unsubscribe = vi.fn();
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: {
            list: vi.fn().mockResolvedValue({ ok: true, tasks: [] }),
            setPinned: vi.fn()
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking }),
            onStateChanged: vi.fn(() => () => {}),
            pause: vi.fn().mockResolvedValue({ ok: true, tracking: snapshot('paused') }),
            resume: vi.fn().mockResolvedValue({ ok: true, tracking: snapshot('running') })
        },
        timebox: {
            onAlert: vi.fn((callback) => {
                emitAlert = callback;

                return unsubscribe;
            })
        }
    };
}

let toastsApi = null;

function Probe() {
    useTimerWorkspace();
    toastsApi = useToasts();

    return null;
}

async function renderAlerts() {
    const view = render(
        <WithTimerWorkspace>
            <Probe />
            <ToastStack />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});

    return view;
}

async function alert(value) {
    await act(async () => emitAlert(value));
}

describe('timebox alert toasts', () => {
    beforeEach(() => {
        localStorage.clear();
        emitAlert = null;
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        delete window.api;
    });

    it('shows the 10-minute warning with Pause, and auto-dismisses it', async () => {
        mockApi(snapshot('running'));
        await renderAlerts();
        vi.useFakeTimers({ shouldAdvanceTime: true });

        await alert(ALERT);

        const toast = screen.getByRole('status');
        expect(toast).toHaveTextContent('10 minutes left');
        expect(toast).toHaveTextContent('Design system audit · 1h 30m timebox');
        expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();

        await act(async () => vi.advanceTimersByTime(8000));
        expect(screen.queryByText('10 minutes left')).toBeNull();
    });

    it('keeps the limit toast until dismissed', async () => {
        mockApi(snapshot('running'));
        await renderAlerts();
        vi.useFakeTimers({ shouldAdvanceTime: true });

        await alert({ ...ALERT, kind: 'limit' });
        await act(async () => vi.advanceTimersByTime(60_000));

        expect(screen.getByRole('status')).toHaveTextContent(
            'Design system audit · 1h 30m · Timer still running'
        );
    });

    it('pauses the alert task from the toast, then dismisses it', async () => {
        mockApi(snapshot('running'));
        await renderAlerts();
        await alert(ALERT);

        await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Pause' })));

        expect(window.api.tracking.pause).toHaveBeenCalledTimes(1);
        expect(screen.queryByText('10 minutes left')).toBeNull();
    });

    it('resumes after a limit that paused the timer', async () => {
        mockApi(snapshot('paused'));
        await renderAlerts();
        await alert({ ...ALERT, kind: 'limit', paused: true });

        expect(screen.getByRole('status')).toHaveTextContent(
            'Design system audit · 1h 30m · Timer paused'
        );

        await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Resume' })));

        expect(window.api.tracking.resume).toHaveBeenCalledTimes(1);
    });

    it('leaves another task alone', async () => {
        mockApi(snapshot('running', 7));
        await renderAlerts();
        await alert(ALERT);

        await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Pause' })));

        expect(window.api.tracking.pause).not.toHaveBeenCalled();
    });

    it('clears confirmation toasts when an alert arrives', async () => {
        mockApi(snapshot('running'));
        await renderAlerts();
        await act(async () =>
            toastsApi.push({ kind: 'confirmation', title: 'Timebox set · 3h', duration: 0 })
        );

        await alert(ALERT);

        expect(screen.queryByText('Timebox set · 3h')).toBeNull();
        expect(screen.getByText('10 minutes left')).toBeInTheDocument();
    });

    it('unsubscribes on unmount', async () => {
        mockApi(snapshot('running'));
        const view = await renderAlerts();

        view.unmount();

        expect(unsubscribe).toHaveBeenCalled();
    });
});
