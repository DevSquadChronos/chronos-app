import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import TopBar from '@/components/layout/TopBar';

const SELECTED = { id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } };

function snapshot(overrides = {}) {
    return {
        sessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'atlas-labs',
        task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        accumulatedMs: 0,
        runningSince: null,
        syncState: 'synced',
        ...overrides
    };
}

function startButton() {
    return screen.getByRole('button', { name: /start timer/i });
}

describe('TopBar', () => {
    afterEach(cleanup);

    it('keeps the start control unavailable with no task picked', () => {
        render(<TopBar />);

        expect(startButton()).toBeDisabled();
        expect(screen.getByText(/not tracking/i)).toBeInTheDocument();
    });

    it('enables the start control once a task is picked', () => {
        render(<TopBar selectedTask={SELECTED} />);

        expect(startButton()).toBeEnabled();
    });

    it('offers pause alone while a session runs', () => {
        render(<TopBar tracking={snapshot()} elapsedMs={45_296_000} />);

        expect(screen.getByRole('button', { name: /pause timer/i })).toBeEnabled();
        expect(screen.queryByRole('button', { name: /start timer/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /stop timer/i })).not.toBeInTheDocument();
        expect(screen.getByText('12:34:56')).toBeInTheDocument();
    });

    it('offers resume alone while a session is paused', () => {
        render(<TopBar tracking={snapshot({ status: 'paused' })} elapsedMs={60_000} />);

        expect(screen.getByRole('button', { name: /resume timer/i })).toBeEnabled();
        expect(screen.queryByRole('button', { name: /pause timer/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /stop timer/i })).not.toBeInTheDocument();
        expect(screen.getByText('00:01:00')).toBeInTheDocument();
    });

    it('shows the tracked task even when the picker has moved on', () => {
        render(
            <TopBar
                tracking={snapshot()}
                selectedTask={{
                    id: 999,
                    title: 'Something else',
                    project: { id: 9, name: 'Another Project' }
                }}
                elapsedMs={0}
            />
        );

        expect(screen.getByText('Offline sync')).toBeInTheDocument();
        expect(screen.getByText('Mobile App')).toBeInTheDocument();
        expect(screen.queryByText('Something else')).not.toBeInTheDocument();
    });

    it('calls the handler behind each control', () => {
        const onStart = vi.fn();
        const onPause = vi.fn();
        const onResume = vi.fn();

        const { rerender } = render(<TopBar selectedTask={SELECTED} onStart={onStart} />);
        startButton().click();
        expect(onStart).toHaveBeenCalledTimes(1);

        rerender(<TopBar tracking={snapshot()} onPause={onPause} />);
        screen.getByRole('button', { name: /pause timer/i }).click();
        expect(onPause).toHaveBeenCalledTimes(1);

        rerender(<TopBar tracking={snapshot({ status: 'paused' })} onResume={onResume} />);
        screen.getByRole('button', { name: /resume timer/i }).click();
        expect(onResume).toHaveBeenCalledTimes(1);
    });

    it('warns when the session has not reached the server', () => {
        render(<TopBar tracking={snapshot({ syncState: 'failed' })} elapsedMs={0} />);

        expect(screen.getByText(/not saved to the server yet/i)).toBeInTheDocument();
    });

    it('says so plainly when the server has refused the session for good', () => {
        render(<TopBar tracking={snapshot({ syncState: 'rejected' })} elapsedMs={0} />);

        expect(screen.getByText(/the server refused this session/i)).toBeInTheDocument();
        expect(screen.queryByText(/not saved to the server yet/i)).not.toBeInTheDocument();
    });

    it('shows a warning when screenshot capture fails', () => {
        render(<TopBar tracking={snapshot()} elapsedMs={0} screenshotWarning={{}} />);

        expect(screen.getByText(/screenshots have stopped working/i)).toBeInTheDocument();
    });

    it('prioritizes the tracking error over a screenshot warning', () => {
        render(
            <TopBar
                tracking={snapshot({ syncState: 'rejected' })}
                elapsedMs={0}
                screenshotWarning={{}}
            />
        );

        expect(screen.getByText(/the server refused this session/i)).toBeInTheDocument();
        expect(screen.queryByText(/screenshots have stopped working/i)).not.toBeInTheDocument();
    });

    it('reports no internet when offline and the connectivity check has failed (DTT-103)', () => {
        render(
            <TopBar
                tracking={snapshot()}
                elapsedMs={0}
                syncStatus={{
                    controlQueue: 'pending',
                    mediaQueue: 'idle',
                    online: false,
                    offline: true
                }}
            />
        );

        expect(screen.getByRole('status')).toHaveTextContent(/no internet/i);
    });

    it('reports the server as unreachable when offline but the internet is fine (DTT-103)', () => {
        render(
            <TopBar
                tracking={snapshot()}
                elapsedMs={0}
                syncStatus={{
                    controlQueue: 'pending',
                    mediaQueue: 'idle',
                    online: true,
                    offline: true
                }}
            />
        );

        expect(screen.getByRole('status')).toHaveTextContent(/can't reach the server/i);
    });

    it('hides the offline indicator once both queues are caught up', () => {
        render(
            <TopBar
                tracking={snapshot()}
                elapsedMs={0}
                syncStatus={{
                    controlQueue: 'idle',
                    mediaQueue: 'idle',
                    online: true,
                    offline: false
                }}
            />
        );

        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('does not show the offline indicator while merely paused for reauth', () => {
        render(
            <TopBar
                tracking={snapshot()}
                elapsedMs={0}
                syncStatus={{
                    controlQueue: 'paused',
                    mediaQueue: 'paused',
                    online: true,
                    offline: false
                }}
            />
        );

        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
});
