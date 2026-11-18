import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TrayMenu from '@/renderer/components/tray/TrayMenu';
import {
    NOW,
    localIso,
    makeActions,
    makeRow,
    makeSession,
    makeState,
    runningState,
    stoppedState
} from './test-utils/tray';

function renderMenu(state = makeState(), actions = makeActions()) {
    render(<TrayMenu state={state} actions={actions} onSearch={vi.fn()} />);

    return actions;
}

function menuEntries() {
    return Array.from(document.querySelectorAll('[role^="menuitem"]'));
}

function enabledItems() {
    return menuEntries().filter((item) => item.getAttribute('aria-disabled') !== 'true');
}

describe('TrayMenu (DTT-181)', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it('is exposed as a labelled menu without the All tasks selector', () => {
        renderMenu();

        expect(screen.getByRole('menu', { name: 'Chronos' })).toBeInTheDocument();
        expect(screen.getAllByRole('menu')).toHaveLength(1);
        expect(screen.queryByRole('menuitem', { name: 'All tasks' })).not.toBeInTheDocument();
    });

    describe('status block', () => {
        it('shows the running task with its ticking time, then Pause and Stop', () => {
            renderMenu(runningState());

            expect(screen.getByTestId('tray-status')).toHaveTextContent('Offline sync');
            expect(screen.getByRole('timer')).toHaveTextContent('05:33');
            expect(screen.getByRole('menuitem', { name: 'Pause timer' })).toBeInTheDocument();
            expect(screen.getByRole('menuitem', { name: 'Stop timer' })).toBeInTheDocument();
            expect(screen.queryByRole('menuitem', { name: /Resume|Start/ })).toBeNull();

            act(() => vi.advanceTimersByTime(2_000));

            expect(screen.getByRole('timer')).toHaveTextContent('05:35');
        });

        it('shows the paused task with the frozen time and Resume only', () => {
            renderMenu();

            expect(screen.getByTestId('tray-status')).toHaveTextContent('Paused · Offline sync');
            expect(screen.getByRole('timer')).toHaveTextContent('05:32');
            expect(screen.getByRole('menuitem', { name: 'Resume timer' })).toBeInTheDocument();
            expect(screen.queryByRole('menuitem', { name: /Pause|Stop|Start/ })).toBeNull();

            act(() => vi.advanceTimersByTime(5_000));

            expect(screen.getByRole('timer')).toHaveTextContent('05:32');
        });

        it('shows No timer running and Start <last task> while stopped', () => {
            renderMenu(stoppedState());

            expect(screen.getByTestId('tray-status')).toHaveTextContent('No timer running');
            expect(screen.queryByRole('timer')).toBeNull();
            expect(
                screen.getByRole('menuitem', { name: 'Start Offline sync' })
            ).toBeInTheDocument();
            expect(screen.queryByRole('menuitem', { name: /Pause|Stop|Resume/ })).toBeNull();
        });

        it('hides the timer action while stopped with no previous task', () => {
            renderMenu(stoppedState({ lastTask: null }));

            expect(screen.queryByRole('menuitem', { name: /^Start/ })).toBeNull();
        });

        it('advances Worked today with the running segment', () => {
            renderMenu(runningState());

            expect(screen.getByTestId('worked-today')).toHaveTextContent('Worked today1h 6m');

            act(() => vi.advanceTimersByTime(60_000));

            expect(screen.getByTestId('worked-today')).toHaveTextContent('1h 7m');
        });

        it('shows 0m worked today on a fresh day', () => {
            renderMenu(stoppedState());

            expect(screen.getByTestId('worked-today')).toHaveTextContent('Worked today0m');
        });
    });

    describe('task sections', () => {
        it('groups today and recently timed rows under labelled groups', () => {
            renderMenu();

            const today = screen.getByRole('group', { name: 'Today' });
            const recent = screen.getByRole('group', { name: 'Recently timed' });

            expect(within(today).getAllByRole('menuitemcheckbox')).toHaveLength(2);
            expect(within(recent).getAllByRole('menuitemcheckbox')).toHaveLength(2);
        });

        it('hides empty sections', () => {
            renderMenu(stoppedState({ recent: [] }));

            expect(screen.queryByRole('group', { name: 'Today' })).toBeNull();
            expect(screen.queryByRole('group', { name: 'Recently timed' })).toBeNull();
        });

        it('checks only the active row', () => {
            renderMenu();

            const rows = screen.getAllByRole('menuitemcheckbox');

            expect(rows.map((row) => row.getAttribute('aria-checked'))).toEqual([
                'true',
                'false',
                'false',
                'false'
            ]);
        });

        it('shows the running time, today time or last day as the trailing value', () => {
            renderMenu(
                makeState({
                    recent: [
                        makeRow({ id: 3, lastTrackedAt: localIso(2026, 9, 4, 15, 0) }),
                        makeRow({ id: 4, lastTrackedAt: localIso(2026, 9, 1, 15, 0) }),
                        makeRow({ id: 5, lastTrackedAt: localIso(2026, 8, 20, 15, 0) }),
                        makeRow({ id: 7 })
                    ]
                })
            );

            const values = screen
                .getAllByRole('menuitemcheckbox')
                .map((row) => row.querySelector('[data-slot="trailing"]').textContent);

            expect(values).toEqual(['05:32', '1h 14m', 'Yesterday', 'Thu', 'Sep 20', '']);
        });

        it('ticks the active row with the status line', () => {
            renderMenu(runningState());

            const active = screen.getByRole('menuitemcheckbox', { checked: true });

            act(() => vi.advanceTimersByTime(3_000));

            expect(active).toHaveTextContent('05:36');
        });

        it('exposes the project name as the row tooltip', () => {
            renderMenu();

            expect(screen.getByRole('menuitemcheckbox', { name: /Push tokens/ })).toHaveAttribute(
                'title',
                'Web Console'
            );
        });

        it('shows an unavailable row when the task list failed', () => {
            renderMenu(makeState({ tasksUnavailable: true, today: [], recent: [], tasks: [] }));

            expect(screen.getByRole('menuitem', { name: 'Unable to load tasks' })).toHaveAttribute(
                'aria-disabled',
                'true'
            );
        });

        it('truncates long names and renders markup as plain text', () => {
            const title = '<img src=x onerror=alert(1)> and a very long task title for the popup';

            renderMenu(makeState({ today: [makeRow({ id: 1, title, todayMs: 60_000 })] }));

            expect(screen.getByText(title)).toHaveClass('truncate');
            expect(document.querySelector('img[src="x"]')).toBeNull();
        });
    });

    describe('actions', () => {
        it('lists the actions with their shortcuts right-aligned', () => {
            renderMenu();

            const expected = [
                ['Search projects & tasks…', '⌘F'],
                ['Edit time…', '⌘E'],
                ['Open Chronos', '⌘O'],
                ['Settings…', '⌘,'],
                ['Quit Chronos', '⌘Q'],
                ['Resume timer', '⌘P']
            ];

            for (const [name, shortcut] of expected) {
                const item = screen.getByRole('menuitem', { name });

                expect(item).toHaveTextContent(shortcut);
                expect(item).toHaveAttribute('aria-keyshortcuts', shortcut.replace('⌘', 'Meta+'));
            }

            expect(screen.getByRole('menuitem', { name: 'Sign out' })).not.toHaveAttribute(
                'aria-keyshortcuts'
            );
        });

        it('labels Stop with its shortcut while running', () => {
            renderMenu(runningState());

            expect(screen.getByRole('menuitem', { name: 'Stop timer' })).toHaveTextContent('⌘.');
        });

        it('shows Sign out only when signed in', () => {
            renderMenu(makeState({ signedIn: false }));

            expect(screen.queryByRole('menuitem', { name: 'Sign out' })).toBeNull();
            expect(screen.getByRole('menuitem', { name: 'Quit Chronos' })).toBeInTheDocument();
        });

        it('disables Edit time when no task is known', () => {
            renderMenu(stoppedState({ lastTask: null }));

            expect(screen.getByRole('menuitem', { name: 'Edit time…' })).toHaveAttribute(
                'aria-disabled',
                'true'
            );
        });
    });

    describe('keyboard', () => {
        it('focuses the menu itself on open', () => {
            renderMenu();

            expect(screen.getByRole('menu')).toHaveFocus();
        });

        it('orders the entries status, today, recently timed, actions, footer', () => {
            renderMenu(runningState({ session: makeSession({ runningSince: NOW }) }));

            expect(enabledItems().map((item) => item.textContent)).toEqual([
                'Pause timer⌘P',
                'Stop timer⌘.',
                'Offline sync05:32',
                'Retry queue1h 14m',
                'Push tokensYesterday',
                'Crash logsThu',
                'Search projects & tasks…⌘F',
                'Edit time…⌘E',
                'Open Chronos⌘O',
                'Settings…⌘,',
                'Sign out',
                'Quit Chronos⌘Q'
            ]);
        });

        it('walks every enabled entry with the arrows and wraps', () => {
            renderMenu(runningState());
            const items = enabledItems();
            const visited = [];

            fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });

            for (let step = 0; step < items.length; step += 1) {
                visited.push(document.activeElement);
                fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
            }

            expect(visited).toEqual(items);
            expect(items[0]).toHaveFocus();

            fireEvent.keyDown(document.activeElement, { key: 'ArrowUp' });

            expect(items.at(-1)).toHaveFocus();
        });

        it('jumps with Home and End and skips disabled entries', () => {
            renderMenu(stoppedState({ lastTask: null, recent: [] }));
            const menu = screen.getByRole('menu');

            fireEvent.keyDown(menu, { key: 'End' });
            expect(screen.getByRole('menuitem', { name: 'Quit Chronos' })).toHaveFocus();

            fireEvent.keyDown(document.activeElement, { key: 'Home' });
            expect(
                screen.getByRole('menuitem', { name: 'Search projects & tasks…' })
            ).toHaveFocus();

            fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
            expect(screen.getByRole('menuitem', { name: 'Open Chronos' })).toHaveFocus();
        });

        it('keeps entries out of the tab order', () => {
            renderMenu();

            for (const item of menuEntries()) {
                expect(item).toHaveAttribute('tabindex', '-1');
            }
        });
    });
});
