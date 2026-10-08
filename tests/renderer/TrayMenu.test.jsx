import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import TrayMenu from '@/renderer/components/tray/TrayMenu';

const NOW = new Date('2026-10-05T10:00:00.000Z').getTime();

function makeSession(overrides = {}) {
    return {
        taskId: 2,
        taskTitle: 'Offline sync',
        projectName: 'Mobile App',
        durationMs: 32_000,
        runningSince: null,
        dailyBaselineMs: 300_000,
        ...overrides
    };
}

function makeState(overrides = {}) {
    return {
        signedIn: true,
        status: 'paused',
        organizationSlug: 'atlas',
        session: makeSession(),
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
                projectName: 'Mobile App',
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

function makeActions() {
    return {
        pauseResume: vi.fn(),
        switchTask: vi.fn(),
        setFlyouts: vi.fn(),
        signOut: vi.fn(),
        quit: vi.fn(),
        dismiss: vi.fn()
    };
}

function renderMenu(state = makeState()) {
    return render(<TrayMenu state={state} actions={makeActions()} />);
}

describe('TrayMenu views', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it('is exposed as a labelled menu', () => {
        renderMenu();

        expect(screen.getByRole('menu', { name: 'Chronos' })).toBeInTheDocument();
    });

    it('shows the running header: Tracking badge, ticking time, Pause, task and project', () => {
        renderMenu(
            makeState({
                status: 'running',
                session: makeSession({ runningSince: NOW - 1_000 })
            })
        );

        expect(screen.getByText('Tracking')).toBeInTheDocument();
        expect(screen.getByRole('timer')).toHaveTextContent('00:05:33');
        expect(screen.getByRole('menuitem', { name: 'Pause tracking' })).toBeInTheDocument();
        expect(screen.queryByRole('menuitem', { name: /Resume/ })).not.toBeInTheDocument();
        expect(screen.getByText('Mobile App')).toBeInTheDocument();
        expect(screen.getAllByText('Offline sync').length).toBeGreaterThan(0);
    });

    it('shows the paused header: Selected badge, frozen time and Resume', () => {
        renderMenu();

        expect(screen.getByText('Selected')).toBeInTheDocument();
        expect(screen.getByRole('timer')).toHaveTextContent('00:05:32');
        expect(screen.getByRole('menuitem', { name: 'Resume tracking' })).toBeInTheDocument();
        expect(screen.queryByRole('menuitem', { name: /Pause/ })).not.toBeInTheDocument();
    });

    it('never offers a Stop control or an Open Chronos row', () => {
        renderMenu(makeState({ status: 'running', session: makeSession({ runningSince: NOW }) }));

        expect(screen.queryByRole('button', { name: /stop/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('menuitem', { name: /stop/i })).not.toBeInTheDocument();
        expect(screen.queryByText('Open Chronos')).not.toBeInTheDocument();
    });

    it('lists the recent tasks with compact durations under a labelled group', () => {
        renderMenu();

        const group = screen.getByRole('group', { name: 'Recently timed' });
        const retry = within(group).getByRole('menuitem', { name: /Retry queue/ });

        expect(retry).toHaveTextContent('1h 14m');
        expect(within(group).getByRole('menuitem', { name: /Push tokens/ })).toHaveTextContent(
            '2m'
        );
        expect(within(group).getAllByRole('menuitem')).toHaveLength(3);
    });

    it('marks the tracked row as current and non-activatable', () => {
        renderMenu();

        const tracked = screen.getByRole('menuitem', { name: /Offline sync\s*5m/ });

        expect(tracked).toHaveAttribute('aria-disabled', 'true');
        expect(tracked).toHaveAttribute('aria-current', 'true');
        expect(screen.getByRole('menuitem', { name: /Retry queue/ })).not.toHaveAttribute(
            'aria-disabled'
        );
    });

    it('keeps the task selector closed with no flyout menus', () => {
        renderMenu();

        const toggle = screen.getByRole('menuitem', { name: 'All tasks' });

        expect(toggle).toHaveAttribute('aria-haspopup', 'menu');
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByRole('menu', { name: 'All tasks' })).not.toBeInTheDocument();
        expect(screen.getAllByRole('menu')).toHaveLength(1);
    });

    it('opens the project menu beside the card on click and the task menu from a project', () => {
        renderMenu();

        fireEvent.click(screen.getByRole('menuitem', { name: 'All tasks' }));

        const projects = screen.getByRole('menu', { name: 'All tasks' });
        expect(screen.getByRole('menuitem', { name: 'All tasks' })).toHaveAttribute(
            'aria-expanded',
            'true'
        );
        expect(within(projects).getAllByRole('menuitem')).toHaveLength(2);
        expect(screen.queryByRole('menu', { name: 'Mobile App' })).not.toBeInTheDocument();

        const mobile = within(projects).getByRole('menuitem', { name: 'Mobile App' });
        expect(mobile).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(mobile);

        const tasks = screen.getByRole('menu', { name: 'Mobile App' });
        expect(mobile).toHaveAttribute('aria-expanded', 'true');
        expect(within(tasks).getByRole('menuitem', { name: 'Retry queue' })).toBeInTheDocument();
        expect(within(tasks).getByRole('menuitem', { name: 'Crash logs' })).toBeInTheDocument();
        expect(screen.queryByRole('menuitem', { name: 'Push tokens' })).not.toBeInTheDocument();
    });

    it('opens the menus on hover like a navbar subnavigation and switches project on hover', () => {
        renderMenu();

        fireEvent.pointerEnter(screen.getByRole('menuitem', { name: 'All tasks' }));
        const projects = screen.getByRole('menu', { name: 'All tasks' });

        fireEvent.pointerEnter(within(projects).getByRole('menuitem', { name: 'Mobile App' }));
        expect(screen.getByRole('menu', { name: 'Mobile App' })).toBeInTheDocument();

        fireEvent.pointerEnter(within(projects).getByRole('menuitem', { name: 'Web Console' }));
        expect(screen.queryByRole('menu', { name: 'Mobile App' })).not.toBeInTheDocument();
        expect(screen.getByRole('menu', { name: 'Web Console' })).toBeInTheDocument();
    });

    it('closes the flyouts when the pointer moves onto another row of the card', () => {
        renderMenu();

        fireEvent.pointerEnter(screen.getByRole('menuitem', { name: 'All tasks' }));
        expect(screen.getByRole('menu', { name: 'All tasks' })).toBeInTheDocument();

        fireEvent.pointerOver(screen.getByRole('menuitem', { name: 'Quit' }));

        expect(screen.queryByRole('menu', { name: 'All tasks' })).not.toBeInTheDocument();
    });

    it('keeps the flyouts open while the pointer crosses the card padding toward them', () => {
        renderMenu();

        fireEvent.pointerEnter(screen.getByRole('menuitem', { name: 'All tasks' }));
        const card = screen.getByRole('menu', { name: 'Chronos' });

        fireEvent.pointerOver(card);
        fireEvent.pointerOver(screen.getByRole('timer'));
        fireEvent.pointerOver(screen.getByText('Recently timed'));

        expect(screen.getByRole('menu', { name: 'All tasks' })).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: 'All tasks' })).toHaveAttribute(
            'aria-expanded',
            'true'
        );
    });

    it('marks the tracked task inside the task menu as current and non-activatable', () => {
        renderMenu();

        fireEvent.click(screen.getByRole('menuitem', { name: 'All tasks' }));
        fireEvent.click(screen.getByRole('menuitem', { name: 'Mobile App' }));

        const tasks = screen.getByRole('menu', { name: 'Mobile App' });
        const tracked = within(tasks).getByRole('menuitem', { name: 'Offline sync' });

        expect(tracked).toHaveAttribute('aria-disabled', 'true');
        expect(tracked).toHaveAttribute('aria-current', 'true');
        expect(within(tasks).getByRole('menuitem', { name: 'Crash logs' })).not.toHaveAttribute(
            'aria-disabled'
        );
    });

    it('truncates long project and task names in the flyouts', () => {
        const name = 'A very long project name that would otherwise break the layout badly';
        const title = 'A very long task title that would otherwise break the popup layout badly';

        renderMenu(
            makeState({
                projects: [{ id: 10, name, tasks: [{ id: 1, title, tracked: false }] }]
            })
        );
        fireEvent.click(screen.getByRole('menuitem', { name: 'All tasks' }));
        fireEvent.click(screen.getByRole('menuitem', { name: new RegExp(name.slice(0, 20)) }));

        expect(screen.getByText(name)).toHaveClass('truncate');
        expect(within(screen.getByRole('menu', { name })).getByText(title)).toHaveClass('truncate');
    });

    it('lays the flyouts out to the right of the card by default and to the left on request', () => {
        const { unmount } = renderMenu();
        expect(screen.getByRole('menu', { name: 'Chronos' }).parentElement).not.toHaveClass(
            'flex-row-reverse'
        );
        unmount();

        render(<TrayMenu state={makeState()} actions={makeActions()} flyoutSide="left" />);
        expect(screen.getByRole('menu', { name: 'Chronos' }).parentElement).toHaveClass(
            'flex-row-reverse'
        );
    });

    it.each([
        ['idle', { status: 'idle', session: null, recent: [], organizationSlug: null }],
        ['tasks unavailable', { tasksUnavailable: true, recent: [], projects: [] }],
        ['no projects', { projects: [] }]
    ])('hides the task selector when %s', (_name, overrides) => {
        renderMenu(makeState(overrides));

        expect(screen.queryByRole('menuitem', { name: 'All tasks' })).not.toBeInTheDocument();
    });

    describe('flyout geometry', () => {
        const heights = { 0: 300, 1: 120, 2: 280 };
        const tops = { all: 250, project: 100 };
        let offsetHeight;
        let getBoundingClientRect;

        beforeEach(() => {
            offsetHeight = vi
                .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
                .mockImplementation(function height() {
                    return heights[this.dataset?.menuColumn] ?? 0;
                });
            getBoundingClientRect = vi
                .spyOn(Element.prototype, 'getBoundingClientRect')
                .mockImplementation(function rect() {
                    const kind = this.dataset?.flyoutTrigger;
                    const top = kind ? tops[kind] : 0;

                    return { top, bottom: top, left: 0, right: 0, width: 0, height: 0 };
                });
        });

        afterEach(() => {
            offsetHeight.mockRestore();
            getBoundingClientRect.mockRestore();
        });

        it('caps a flyout at the card height so it never grows the popup', () => {
            heights['1'] = 500;
            renderMenu();

            fireEvent.click(screen.getByRole('menuitem', { name: 'All tasks' }));

            expect(screen.getByRole('menu', { name: 'All tasks' })).toHaveStyle({
                maxHeight: '300px'
            });

            heights['1'] = 120;
        });

        it('slides a flyout up so its bottom stays inside the card', () => {
            renderMenu();

            fireEvent.click(screen.getByRole('menuitem', { name: 'All tasks' }));

            expect(screen.getByRole('menu', { name: 'All tasks' })).toHaveStyle({
                marginTop: '180px'
            });
        });

        it('keeps the popup height constant while moving between projects', () => {
            renderMenu();
            fireEvent.click(screen.getByRole('menuitem', { name: 'All tasks' }));

            fireEvent.pointerEnter(screen.getByRole('menuitem', { name: 'Mobile App' }));

            const tasks = screen.getByRole('menu', { name: 'Mobile App' });

            expect(tasks).toHaveStyle({ marginTop: '20px' });
            expect(20 + heights['2']).toBeLessThanOrEqual(heights['0']);

            fireEvent.pointerEnter(screen.getByRole('menuitem', { name: 'Web Console' }));

            expect(screen.getByRole('menu', { name: 'Web Console' })).toHaveStyle({
                marginTop: '20px'
            });
        });

        it('keeps the requested top when the flyout already fits', () => {
            heights['1'] = 40;
            renderMenu();

            fireEvent.click(screen.getByRole('menuitem', { name: 'All tasks' }));

            expect(screen.getByRole('menu', { name: 'All tasks' })).toHaveStyle({
                marginTop: '250px'
            });

            heights['1'] = 120;
        });
    });

    it('shows only the footer when idle', () => {
        renderMenu(
            makeState({ status: 'idle', session: null, recent: [], organizationSlug: null })
        );

        expect(screen.queryByText('No active session')).not.toBeInTheDocument();
        expect(screen.queryByRole('separator')).not.toBeInTheDocument();
        expect(screen.queryByRole('timer')).not.toBeInTheDocument();
        expect(screen.queryByRole('menuitem', { name: /Pause|Resume/ })).not.toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: 'Quit' })).toBeInTheDocument();
    });

    it('shows the unavailable state in the list area and keeps the header', () => {
        renderMenu(makeState({ tasksUnavailable: true, recent: [] }));

        expect(screen.getByText('Unable to load tasks')).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: 'Resume tracking' })).toBeInTheDocument();
        expect(screen.queryByRole('group', { name: 'Recently timed' })).not.toBeInTheDocument();
    });

    it('shows Sign out only when signed in', () => {
        const { unmount } = renderMenu(makeState({ signedIn: true }));
        expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: 'Quit' })).toBeInTheDocument();
        unmount();

        renderMenu(makeState({ signedIn: false }));
        expect(screen.queryByRole('menuitem', { name: 'Sign out' })).not.toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: 'Quit' })).toBeInTheDocument();
    });

    it('truncates long names with CSS instead of cutting the text', () => {
        const title = 'A very long task title that would otherwise break the popup layout badly';
        const projectName = 'A very long project name that would otherwise break the layout';

        renderMenu(
            makeState({
                session: makeSession({ taskTitle: title, projectName }),
                recent: [{ id: 1, title, projectName, durationSeconds: 60, tracked: false }]
            })
        );

        for (const element of screen.getAllByText(title)) {
            expect(element).toHaveClass('truncate');
        }
        expect(screen.getByText(projectName)).toHaveClass('truncate');
    });

    it('renders markup in task titles as plain text', () => {
        const title = '<img src=x onerror=alert(1)>';

        renderMenu(
            makeState({
                session: makeSession({ taskTitle: title }),
                recent: [
                    { id: 1, title, projectName: 'Mobile App', durationSeconds: 60, tracked: false }
                ]
            })
        );

        expect(screen.getAllByText(title).length).toBeGreaterThan(0);
        expect(document.querySelector('img[src="x"]')).toBeNull();
    });
});
