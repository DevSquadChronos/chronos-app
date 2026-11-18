import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TrayApp from '@/renderer/components/tray/TrayApp';
import { makeRow, makeState, mockTrayApi, runningState, stoppedState } from './test-utils/tray';

let api;
let pushes;

async function renderTray(state = makeState()) {
    ({ api, pushes } = mockTrayApi(state));
    render(<TrayApp />);
    await screen.findByRole('menu');
}

const click = (role, name) => fireEvent.click(screen.getByRole(role, { name }));

describe('TrayApp actions (DTT-181)', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        cleanup();
        delete window.api;
        vi.restoreAllMocks();
    });

    describe('timer actions', () => {
        it('pauses from Pause timer and stays open', async () => {
            await renderTray(runningState());

            click('menuitem', 'Pause timer');

            await waitFor(() => expect(api.tracking.pause).toHaveBeenCalledTimes(1));
            expect(api.tray.dismiss).not.toHaveBeenCalled();
        });

        it('stops from Stop timer and stays open', async () => {
            await renderTray(runningState());

            click('menuitem', 'Stop timer');

            await waitFor(() => expect(api.tracking.stop).toHaveBeenCalledTimes(1));
            expect(api.tracking.pause).not.toHaveBeenCalled();
            expect(api.tray.dismiss).not.toHaveBeenCalled();
        });

        it('resumes from Resume timer', async () => {
            await renderTray();

            click('menuitem', 'Resume timer');

            await waitFor(() => expect(api.tracking.resume).toHaveBeenCalledTimes(1));
        });

        it('starts the last task from Start <task>', async () => {
            await renderTray(stoppedState());

            click('menuitem', 'Start Offline sync');

            await waitFor(() =>
                expect(api.tracking.start).toHaveBeenCalledWith({
                    organizationSlug: 'atlas',
                    taskId: 2,
                    taskTitle: 'Offline sync',
                    projectName: 'Mobile App'
                })
            );
        });

        it('shows the stopped state once main pushes it', async () => {
            await renderTray(runningState());

            act(() => pushes.state(stoppedState()));

            expect(await screen.findByText('No timer running')).toBeInTheDocument();
            expect(screen.getByRole('menuitem', { name: 'Start Offline sync' })).toBeVisible();
        });
    });

    describe('task rows', () => {
        it('switches to a non-active row with the full payload and stays open', async () => {
            await renderTray(runningState());

            click('menuitemcheckbox', /Push tokens/);

            await waitFor(() =>
                expect(api.tracking.switchTask).toHaveBeenCalledWith({
                    organizationSlug: 'atlas',
                    taskId: 3,
                    taskTitle: 'Push tokens',
                    projectName: 'Web Console'
                })
            );
            expect(api.tray.dismiss).not.toHaveBeenCalled();
        });

        it('pauses when the running active row is clicked', async () => {
            await renderTray(runningState());

            click('menuitemcheckbox', /Offline sync/);

            await waitFor(() => expect(api.tracking.pause).toHaveBeenCalledTimes(1));
            expect(api.tracking.switchTask).not.toHaveBeenCalled();
        });

        it('resumes when the paused active row is clicked', async () => {
            await renderTray();

            click('menuitemcheckbox', /Offline sync/);

            await waitFor(() => expect(api.tracking.resume).toHaveBeenCalledTimes(1));
            expect(api.tracking.switchTask).not.toHaveBeenCalled();
        });

        it('starts tracking on a row picked while stopped', async () => {
            await renderTray(stoppedState());

            click('menuitemcheckbox', /Crash logs/);

            await waitFor(() =>
                expect(api.tracking.start).toHaveBeenCalledWith({
                    organizationSlug: 'atlas',
                    taskId: 4,
                    taskTitle: 'Crash logs',
                    projectName: 'Mobile App'
                })
            );
            expect(api.tracking.switchTask).not.toHaveBeenCalled();
        });

        it('switches from a paused session to another row', async () => {
            await renderTray(makeState({ today: [makeRow({ id: 1, todayMs: 60_000 })] }));

            click('menuitemcheckbox', /Retry queue/);

            await waitFor(() => expect(api.tracking.switchTask).toHaveBeenCalledTimes(1));
        });
    });

    describe('navigation actions', () => {
        it('opens Edit time for the session task, then dismisses', async () => {
            await renderTray(runningState());

            click('menuitem', 'Edit time…');

            await waitFor(() => expect(api.tray.dismiss).toHaveBeenCalledTimes(1));
            expect(api.webApp.openTimeEdit).toHaveBeenCalledWith({
                organizationSlug: 'atlas',
                taskId: 2
            });
        });

        it('opens Edit time for the last task while stopped', async () => {
            await renderTray(
                stoppedState({ lastTask: { id: 4, title: 'Crash logs', projectName: 'Mobile' } })
            );

            click('menuitem', 'Edit time…');

            await waitFor(() =>
                expect(api.webApp.openTimeEdit).toHaveBeenCalledWith({
                    organizationSlug: 'atlas',
                    taskId: 4
                })
            );
        });

        it('does nothing on Edit time when no task is known', async () => {
            await renderTray(stoppedState({ lastTask: null }));

            click('menuitem', 'Edit time…');
            await Promise.resolve();

            expect(api.webApp.openTimeEdit).not.toHaveBeenCalled();
            expect(api.tray.dismiss).not.toHaveBeenCalled();
        });

        it.each(['Open Chronos', 'Settings…'])('%s opens the main window', async (name) => {
            await renderTray();

            click('menuitem', name);

            await waitFor(() => expect(api.tray.openWindow).toHaveBeenCalledTimes(1));
        });

        it.each([
            ['Sign out', 'signOut'],
            ['Quit Chronos', 'quit']
        ])('%s calls tray.%s', async (name, method) => {
            await renderTray();

            click('menuitem', name);

            await waitFor(() => expect(api.tray[method]).toHaveBeenCalledTimes(1));
        });

        it('opens the search view from Search projects & tasks…', async () => {
            await renderTray();

            click('menuitem', 'Search projects & tasks…');

            expect(await screen.findByRole('combobox')).toHaveFocus();
            expect(screen.queryByRole('menu')).toBeNull();
        });
    });

    describe('popup lifecycle', () => {
        it('logs a failed result without leaking the payload and stays open', async () => {
            await renderTray(runningState());
            api.tracking.stop.mockResolvedValue({ ok: false, error: { code: 'not_tracking' } });

            click('menuitem', 'Stop timer');

            await waitFor(() =>
                expect(console.error).toHaveBeenCalledWith(
                    '[tray-popup] action failed',
                    'not_tracking'
                )
            );
            expect(api.tray.dismiss).not.toHaveBeenCalled();
        });

        it('logs a rejected call and stays open', async () => {
            await renderTray(runningState());
            api.tracking.pause.mockRejectedValue(new Error('boom'));

            click('menuitem', 'Pause timer');

            await waitFor(() =>
                expect(console.error).toHaveBeenCalledWith('[tray-popup] action failed', 'boom')
            );
        });

        it('returns to the menu and focuses it when the popup is shown again', async () => {
            await renderTray();
            click('menuitem', 'Search projects & tasks…');
            await screen.findByRole('combobox');

            act(() => pushes.shown());

            expect(await screen.findByRole('menu')).toHaveFocus();
        });

        it('reports its content height to main', async () => {
            const frame = vi
                .spyOn(window, 'requestAnimationFrame')
                .mockImplementation((callback) => {
                    callback(0);

                    return 1;
                });
            vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(240.4);
            const observed = [];
            const original = globalThis.ResizeObserver;
            globalThis.ResizeObserver = class {
                constructor(callback) {
                    observed.push(callback);
                }
                observe() {}
                disconnect() {}
            };

            await renderTray();
            observed.forEach((callback) => callback());

            expect(api.tray.setHeight).toHaveBeenCalledWith(241);

            globalThis.ResizeObserver = original;
            frame.mockRestore();
        });
    });
});
