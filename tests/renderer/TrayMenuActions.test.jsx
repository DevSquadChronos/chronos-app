import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TrayApp from '@/renderer/components/tray/TrayApp';

function makeState(overrides = {}) {
    return {
        signedIn: true,
        status: 'paused',
        organizationSlug: 'atlas',
        session: {
            taskId: 2,
            taskTitle: 'Offline sync',
            projectName: 'Mobile App',
            durationMs: 32_000,
            runningSince: null,
            dailyBaselineMs: 300_000
        },
        tasksUnavailable: false,
        projects: [
            {
                id: 10,
                name: 'Mobile App',
                tasks: [
                    { id: 1, title: 'Retry queue', tracked: false },
                    { id: 2, title: 'Offline sync', tracked: true },
                    { id: 4, title: 'Crash logs', tracked: false }
                ]
            },
            {
                id: 20,
                name: 'Web Console',
                tasks: [{ id: 3, title: 'Push tokens', tracked: false }]
            }
        ],
        recent: [
            {
                id: 1,
                title: 'Retry queue',
                projectName: 'Mobile App',
                durationSeconds: 4440,
                tracked: false
            },
            {
                id: 3,
                title: 'Push tokens',
                projectName: 'Web Console',
                durationSeconds: 120,
                tracked: false
            },
            {
                id: 2,
                title: 'Offline sync',
                projectName: 'Mobile App',
                durationSeconds: 332,
                tracked: true
            }
        ],
        ...overrides
    };
}

function runningState() {
    return makeState({
        status: 'running',
        session: { ...makeState().session, runningSince: Date.now() }
    });
}

let pushState;
let pushShown;
let api;

function mockApi(state = makeState()) {
    api = {
        tray: {
            getMenuState: vi.fn().mockResolvedValue(state),
            onMenuState: vi.fn((callback) => {
                pushState = callback;
                return () => {};
            }),
            onShown: vi.fn((callback) => {
                pushShown = callback;
                return () => {};
            }),
            signOut: vi.fn().mockResolvedValue(undefined),
            quit: vi.fn().mockResolvedValue(undefined),
            setHeight: vi.fn().mockResolvedValue(undefined),
            setFlyouts: vi.fn().mockResolvedValue(undefined),
            dismiss: vi.fn().mockResolvedValue(undefined)
        },
        tracking: {
            pause: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            resume: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            switchTask: vi.fn().mockResolvedValue({ ok: true, tracking: null })
        }
    };

    window.api = api;
}

async function renderTray(state) {
    mockApi(state);
    render(<TrayApp />);
    await screen.findByRole('menu');
}

describe('TrayApp actions', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        cleanup();
        delete window.api;
        vi.restoreAllMocks();
    });

    it('pauses a running session from the header button and stays open', async () => {
        await renderTray(runningState());

        fireEvent.click(screen.getByRole('menuitem', { name: 'Pause tracking' }));

        await waitFor(() => expect(api.tracking.pause).toHaveBeenCalledTimes(1));
        expect(api.tracking.resume).not.toHaveBeenCalled();
        expect(api.tray.dismiss).not.toHaveBeenCalled();
    });

    it('resumes a paused session from the header button and stays open', async () => {
        await renderTray(makeState({ status: 'paused' }));

        fireEvent.click(screen.getByRole('menuitem', { name: 'Resume tracking' }));

        await waitFor(() => expect(api.tracking.resume).toHaveBeenCalledTimes(1));
        expect(api.tracking.pause).not.toHaveBeenCalled();
        expect(api.tray.dismiss).not.toHaveBeenCalled();
    });

    it('switches to a recent task with the full payload and stays open', async () => {
        await renderTray();

        fireEvent.click(screen.getByRole('menuitem', { name: /Push tokens/ }));

        await waitFor(() => expect(api.tracking.switchTask).toHaveBeenCalled());
        expect(api.tray.dismiss).not.toHaveBeenCalled();
        expect(api.tracking.switchTask).toHaveBeenCalledWith({
            organizationSlug: 'atlas',
            taskId: 3,
            taskTitle: 'Push tokens',
            projectName: 'Web Console'
        });
    });

    it('switches to a task picked through All tasks and a project, and stays open', async () => {
        await renderTray();

        fireEvent.click(screen.getByRole('menuitem', { name: 'All tasks' }));
        fireEvent.click(screen.getByRole('menuitem', { name: 'Mobile App' }));
        fireEvent.click(screen.getByRole('menuitem', { name: 'Crash logs' }));

        await waitFor(() => expect(api.tracking.switchTask).toHaveBeenCalled());
        expect(api.tray.dismiss).not.toHaveBeenCalled();
        expect(api.tracking.switchTask).toHaveBeenCalledWith({
            organizationSlug: 'atlas',
            taskId: 4,
            taskTitle: 'Crash logs',
            projectName: 'Mobile App'
        });
    });

    it('does nothing when the tracked task is clicked inside the selector', async () => {
        await renderTray();

        fireEvent.click(screen.getByRole('menuitem', { name: 'All tasks' }));
        fireEvent.click(screen.getByRole('menuitem', { name: 'Mobile App' }));
        fireEvent.click(
            within(screen.getByRole('menu', { name: 'Mobile App' })).getByRole('menuitem', {
                name: 'Offline sync'
            })
        );

        expect(api.tracking.switchTask).not.toHaveBeenCalled();
        expect(api.tray.dismiss).not.toHaveBeenCalled();
    });

    it('does nothing when the tracked row is clicked', async () => {
        await renderTray();

        fireEvent.click(screen.getByRole('menuitem', { name: /Offline sync/ }));

        expect(api.tracking.switchTask).not.toHaveBeenCalled();
        expect(api.tray.dismiss).not.toHaveBeenCalled();
    });

    it('logs a failed result without leaking the payload and stays open', async () => {
        await renderTray(runningState());
        api.tracking.pause.mockResolvedValue({ ok: false, error: { code: 'session_expired' } });

        fireEvent.click(screen.getByRole('menuitem', { name: 'Pause tracking' }));

        await waitFor(() =>
            expect(console.error).toHaveBeenCalledWith(
                '[tray-popup] action failed',
                'session_expired'
            )
        );
        expect(api.tray.dismiss).not.toHaveBeenCalled();
    });

    it('logs a rejected call and stays open', async () => {
        await renderTray(runningState());
        api.tracking.pause.mockRejectedValue(new Error('boom'));

        fireEvent.click(screen.getByRole('menuitem', { name: 'Pause tracking' }));

        await waitFor(() =>
            expect(console.error).toHaveBeenCalledWith('[tray-popup] action failed', 'boom')
        );
        expect(api.tray.dismiss).not.toHaveBeenCalled();
    });

    it.each([
        ['Sign out', 'signOut'],
        ['Quit', 'quit']
    ])('%s calls tray.%s', async (name, method) => {
        await renderTray();

        fireEvent.click(screen.getByRole('menuitem', { name }));

        await waitFor(() => expect(api.tray[method]).toHaveBeenCalledTimes(1));
    });

    it('dismisses on Escape', async () => {
        await renderTray();

        fireEvent.keyDown(document, { key: 'Escape' });

        expect(api.tray.dismiss).toHaveBeenCalledTimes(1);
    });

    it('re-renders when main pushes a new state', async () => {
        await renderTray(runningState());

        act(() => pushState(makeState({ status: 'paused' })));

        expect(
            await screen.findByRole('menuitem', { name: 'Resume tracking' })
        ).toBeInTheDocument();
    });

    it('reports its content height to main', async () => {
        const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
            callback(0);
            return 1;
        });
        const heightSpy = vi
            .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
            .mockReturnValue(240.4);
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
        heightSpy.mockRestore();
        frame.mockRestore();
    });
});

describe('TrayApp keyboard', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    function enabledItems() {
        return screen
            .getAllByRole('menuitem')
            .filter((item) => item.getAttribute('aria-disabled') !== 'true');
    }

    it('focuses the menu itself on open so no item looks pre-selected', async () => {
        await renderTray();

        await waitFor(() => expect(screen.getByRole('menu')).toHaveFocus());
    });

    it('moves to the header button with ArrowDown and to Quit with ArrowUp from the menu', async () => {
        await renderTray();
        const menu = screen.getByRole('menu');

        await waitFor(() => expect(menu).toHaveFocus());

        fireEvent.keyDown(menu, { key: 'ArrowDown' });
        expect(enabledItems()[0]).toHaveFocus();
        expect(enabledItems()[0]).toHaveAccessibleName('Resume tracking');

        menu.focus();
        fireEvent.keyDown(menu, { key: 'ArrowUp' });
        expect(enabledItems().at(-1)).toHaveFocus();
    });

    it('orders items header, recent rows, Sign out, Quit and skips the tracked row', async () => {
        await renderTray();

        expect(
            enabledItems().map((item) => item.getAttribute('aria-label') ?? item.textContent)
        ).toEqual([
            'Resume tracking',
            'Retry queue1h 14m',
            'Push tokens2m',
            'All tasks',
            'Sign out',
            'Quit'
        ]);
    });

    it('moves with ArrowDown/ArrowUp and wraps', async () => {
        await renderTray();
        const items = enabledItems();
        const menu = screen.getByRole('menu');

        fireEvent.keyDown(menu, { key: 'Home' });
        expect(items[0]).toHaveFocus();

        fireEvent.keyDown(menu, { key: 'ArrowDown' });
        expect(items[1]).toHaveFocus();

        fireEvent.keyDown(menu, { key: 'ArrowDown' });
        expect(items[2]).toHaveFocus();

        fireEvent.keyDown(menu, { key: 'ArrowUp' });
        expect(items[1]).toHaveFocus();

        fireEvent.keyDown(menu, { key: 'ArrowUp' });
        fireEvent.keyDown(menu, { key: 'ArrowUp' });
        expect(items.at(-1)).toHaveFocus();

        fireEvent.keyDown(menu, { key: 'ArrowDown' });
        expect(items[0]).toHaveFocus();
    });

    it('jumps to the first and last items with Home and End', async () => {
        await renderTray();
        const items = enabledItems();
        const menu = screen.getByRole('menu');

        fireEvent.keyDown(menu, { key: 'End' });
        expect(items.at(-1)).toHaveFocus();
        expect(items.at(-1)).toHaveAccessibleName('Quit');

        fireEvent.keyDown(menu, { key: 'Home' });
        expect(items[0]).toHaveFocus();
    });

    it('keeps items out of the tab order so focus only moves with the arrow keys', async () => {
        await renderTray();

        for (const item of screen.getAllByRole('menuitem')) {
            expect(item).toHaveAttribute('tabindex', '-1');
        }
    });

    it('reports the open flyout depth to main and resets it when closed', async () => {
        await renderTray();

        fireEvent.click(screen.getByRole('menuitem', { name: 'All tasks' }));
        await waitFor(() => expect(api.tray.setFlyouts).toHaveBeenLastCalledWith(1));

        fireEvent.click(screen.getByRole('menuitem', { name: 'Mobile App' }));
        await waitFor(() => expect(api.tray.setFlyouts).toHaveBeenLastCalledWith(2));

        fireEvent.pointerOver(screen.getByRole('menuitem', { name: 'Quit' }));
        await waitFor(() => expect(api.tray.setFlyouts).toHaveBeenLastCalledWith(0));
    });

    it('does not report a flyout depth while nothing is open', async () => {
        await renderTray();

        expect(api.tray.setFlyouts).not.toHaveBeenCalled();
    });

    it('opens the menus with the right arrow and keeps Up/Down inside the focused menu', async () => {
        await renderTray();
        const allTasks = screen.getByRole('menuitem', { name: 'All tasks' });

        allTasks.focus();
        fireEvent.keyDown(allTasks, { key: 'ArrowRight' });

        const projects = screen.getByRole('menu', { name: 'All tasks' });
        const mobile = within(projects).getByRole('menuitem', { name: 'Mobile App' });
        const web = within(projects).getByRole('menuitem', { name: 'Web Console' });
        await waitFor(() => expect(mobile).toHaveFocus());

        fireEvent.keyDown(mobile, { key: 'ArrowDown' });
        expect(web).toHaveFocus();

        fireEvent.keyDown(web, { key: 'ArrowDown' });
        expect(mobile).toHaveFocus();

        fireEvent.keyDown(mobile, { key: 'ArrowRight' });

        const tasks = screen.getByRole('menu', { name: 'Mobile App' });
        const retry = within(tasks).getByRole('menuitem', { name: 'Retry queue' });
        await waitFor(() => expect(retry).toHaveFocus());

        fireEvent.keyDown(retry, { key: 'End' });
        expect(within(tasks).getByRole('menuitem', { name: 'Crash logs' })).toHaveFocus();
    });

    it('closes the innermost menu first with Escape or the left arrow and refocuses its trigger', async () => {
        await renderTray();
        const allTasks = screen.getByRole('menuitem', { name: 'All tasks' });

        allTasks.focus();
        fireEvent.keyDown(allTasks, { key: 'ArrowRight' });
        const mobile = await screen.findByRole('menuitem', { name: 'Mobile App' });
        await waitFor(() => expect(mobile).toHaveFocus());
        fireEvent.keyDown(mobile, { key: 'ArrowRight' });
        const retry = await screen.findByRole('menuitem', { name: 'Retry queue' });
        await waitFor(() => expect(retry).toHaveFocus());

        fireEvent.keyDown(retry, { key: 'Escape' });

        expect(screen.queryByRole('menu', { name: 'Mobile App' })).not.toBeInTheDocument();
        await waitFor(() =>
            expect(screen.getByRole('menuitem', { name: 'Mobile App' })).toHaveFocus()
        );
        expect(api.tray.dismiss).not.toHaveBeenCalled();

        fireEvent.keyDown(document.activeElement, { key: 'ArrowLeft' });

        expect(screen.queryByRole('menu', { name: 'All tasks' })).not.toBeInTheDocument();
        await waitFor(() =>
            expect(screen.getByRole('menuitem', { name: 'All tasks' })).toHaveFocus()
        );
        expect(api.tray.dismiss).not.toHaveBeenCalled();

        fireEvent.keyDown(document.activeElement, { key: 'Escape' });

        expect(api.tray.dismiss).toHaveBeenCalledTimes(1);
    });

    it('mirrors the arrows when the flyouts open to the left', async () => {
        await renderTray();
        act(() => pushShown({ flyoutSide: 'left' }));
        const allTasks = await screen.findByRole('menuitem', { name: 'All tasks' });

        allTasks.focus();
        fireEvent.keyDown(allTasks, { key: 'ArrowRight' });
        expect(screen.queryByRole('menu', { name: 'All tasks' })).not.toBeInTheDocument();

        fireEvent.keyDown(allTasks, { key: 'ArrowLeft' });
        const mobile = await screen.findByRole('menuitem', { name: 'Mobile App' });
        await waitFor(() => expect(mobile).toHaveFocus());

        fireEvent.keyDown(mobile, { key: 'ArrowRight' });

        expect(screen.queryByRole('menu', { name: 'All tasks' })).not.toBeInTheDocument();
    });

    it('collapses the task selector when the popup is shown again', async () => {
        await renderTray();

        fireEvent.click(screen.getByRole('menuitem', { name: 'All tasks' }));
        expect(screen.getByRole('menuitem', { name: 'Mobile App' })).toBeInTheDocument();

        act(() => pushShown());

        await waitFor(() =>
            expect(screen.queryByRole('menuitem', { name: 'Mobile App' })).not.toBeInTheDocument()
        );
    });

    it('resets focus to the menu when the popup is shown again', async () => {
        await renderTray();
        const menu = screen.getByRole('menu');

        fireEvent.keyDown(menu, { key: 'End' });
        expect(enabledItems().at(-1)).toHaveFocus();

        act(() => pushShown());

        await waitFor(() => expect(screen.getByRole('menu')).toHaveFocus());
    });
});
