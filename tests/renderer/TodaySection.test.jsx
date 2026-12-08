import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NewTaskDialog from '@/renderer/components/sidebar/NewTaskDialog';
import RecentlyTimedSection from '@/renderer/components/sidebar/RecentlyTimedSection';
import SidebarSearch from '@/renderer/components/sidebar/SidebarSearch';
import TodaySection from '@/renderer/components/sidebar/TodaySection';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];
const TASKS = [
    {
        id: 501,
        title: 'Offline sync',
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0,
        lastTrackedAt: null,
        pinnedToday: false
    }
];

function pinnedTask(id, title, overrides = {}) {
    return {
        id,
        title,
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0,
        lastTrackedAt: null,
        pinnedToday: true,
        ...overrides
    };
}

function mockApi({ tasks = TASKS, tracking = null, setPinned } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: {
            list: vi.fn().mockResolvedValue({ ok: true, tasks }),
            setPinned: setPinned ?? vi.fn().mockReturnValue(new Promise(() => {}))
        },
        tracking: {
            start: vi.fn().mockReturnValue(new Promise(() => {})),
            getState: vi.fn().mockResolvedValue({ ok: true, tracking }),
            onStateChanged: vi.fn(() => () => {}),
            switchTask: vi.fn().mockResolvedValue({ ok: true })
        }
    };
}

async function renderSection() {
    const result = render(
        <WithTimerWorkspace>
            <SidebarSearch />
            <TodaySection />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});

    return result;
}

describe('TodaySection', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('heads the section with Today', async () => {
        mockApi();
        await renderSection();

        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/^today$/i);
    });

    it('opens the New task window from its New task action (DTT-167)', async () => {
        mockApi();
        window.api.projects = { list: vi.fn().mockResolvedValue({ ok: true, projects: [] }) };
        render(
            <WithTimerWorkspace>
                <TodaySection />
                <NewTaskDialog />
            </WithTimerWorkspace>
        );
        await act(async () => {});
        await act(async () => {});

        const action = screen.getByRole('button', { name: /new task/i });

        expect(action).toBeEnabled();

        await act(async () => fireEvent.click(action));

        expect(screen.getByRole('dialog', { name: 'New task' })).toBeInTheDocument();
    });

    it('lists a created task at the bottom of Today and counts it (DTT-167)', async () => {
        mockApi({ tasks: [pinnedTask(1, 'Fix timer drift')] });
        window.api.tasks.create = vi.fn().mockResolvedValue({
            ok: true,
            task: pinnedTask(2, 'Pair with Ana')
        });

        let newTask;
        function Grab() {
            newTask = useTimerWorkspace().newTask;

            return null;
        }

        render(
            <WithTimerWorkspace>
                <TodaySection />
                <Grab />
            </WithTimerWorkspace>
        );
        await act(async () => {});
        await act(async () => {});

        await act(async () => {
            await newTask.create({ title: 'Pair with Ana', projectId: 7 });
        });

        const rows = [...document.querySelectorAll('[data-row-id^="today:"]')].map((element) =>
            element.getAttribute('data-row-id')
        );

        expect(rows).toEqual(['today:1', 'today:2']);
        expect(screen.getByRole('button', { name: 'Unpin Pair with Ana' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('· 2 pinned');
    });

    it('explains how to plan the day while nothing is planned', async () => {
        mockApi();
        await renderSection();

        expect(screen.getByText('Pin an item to plan it')).toBeInTheDocument();
        expect(
            screen.getByText(
                'Pin or drag tasks here for the rest of today. You can start any task without planning it.'
            )
        ).toBeInTheDocument();
    });

    it('steps aside while the member is searching', async () => {
        mockApi();
        await renderSection();

        fireEvent.change(screen.getByPlaceholderText('Search projects & tasks'), {
            target: { value: 'sync' }
        });

        expect(screen.queryByText('Pin an item to plan it')).not.toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: /today/i })).not.toBeInTheDocument();
    });

    describe('with pinned tasks (DTT-165)', () => {
        it("lists each pinned task with its project and today's time, without the empty card", async () => {
            mockApi({
                tasks: [
                    pinnedTask(1, 'Fix timer drift', { trackedSecondsToday: 7080 }),
                    pinnedTask(2, 'Add pause reason')
                ]
            });
            await renderSection();

            expect(screen.queryByText('Pin an item to plan it')).not.toBeInTheDocument();
            expect(screen.getByRole('button', { name: /^Fix timer drift/ })).toHaveTextContent(
                'Mobile App'
            );
            expect(screen.getByText('1h 58m')).toBeInTheDocument();
            expect(screen.queryByText('—')).not.toBeInTheDocument();
            expect(screen.getByRole('button', { name: /^Fix timer drift/ })).not.toHaveTextContent(
                'Today'
            );
            expect(screen.getByRole('button', { name: 'Unpin Fix timer drift' })).toHaveAttribute(
                'aria-pressed',
                'true'
            );
        });

        it('counts the pins and their time in the heading', async () => {
            mockApi({
                tasks: [
                    pinnedTask(1, 'Fix timer drift', { trackedSecondsToday: 7080 }),
                    pinnedTask(2, 'Add pause reason', { trackedSecondsToday: 5000 })
                ]
            });
            await renderSection();

            expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
                'Today· 2 pinned · 3h 21m'
            );
        });

        it('shows <1m while the pins add up to under a minute', async () => {
            mockApi({ tasks: [pinnedTask(1, 'Fix timer drift', { trackedSecondsToday: 59 })] });
            await renderSection();

            expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
                'Today· 1 pinned · <1m'
            );
        });

        it('leaves out the time while nothing is tracked on the pins', async () => {
            mockApi({ tasks: [pinnedTask(1, 'Fix timer drift', { trackedSecondsToday: 0 })] });
            await renderSection();

            expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Today· 1 pinned');
            expect(screen.getByRole('heading', { level: 2 })).not.toHaveTextContent('0m');
        });

        it('shows the running style for the tracked pinned task', async () => {
            mockApi({
                tasks: [pinnedTask(1, 'Fix timer drift')],
                tracking: {
                    sessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
                    organizationSlug: 'acme',
                    task: { id: 1, title: 'Fix timer drift', projectName: 'Mobile App' },
                    status: 'running',
                    startedAt: new Date().toISOString(),
                    durationMs: 0,
                    runningSince: Date.now(),
                    syncState: 'synced',
                    dailyBaselineMs: 5_000
                }
            });
            await renderSection();

            expect(screen.getByRole('button', { name: /^Fix timer drift/ })).toHaveAttribute(
                'data-tracked',
                'true'
            );
            expect(screen.getByTestId('live-dot')).toBeInTheDocument();
        });

        it('selects a row in the Today section', async () => {
            mockApi({ tasks: [pinnedTask(1, 'Fix timer drift')] });
            await renderSection();

            fireEvent.click(screen.getByRole('button', { name: /^Fix timer drift/ }));

            expect(screen.getByRole('button', { name: /^Fix timer drift/ })).toHaveAttribute(
                'aria-pressed',
                'true'
            );
        });

        it('unpins from the pin without selecting the row', async () => {
            mockApi({ tasks: [pinnedTask(1, 'Fix timer drift')] });
            await renderSection();

            fireEvent.click(screen.getByRole('button', { name: 'Unpin Fix timer drift' }));

            expect(window.api.tasks.setPinned).toHaveBeenCalledWith('acme', 1, false);
            expect(
                screen.queryByRole('button', { name: /^Fix timer drift/ })
            ).not.toBeInTheDocument();
        });

        it('shows only the pinned tasks matching the search', async () => {
            mockApi({
                tasks: [pinnedTask(1, 'Fix timer drift'), pinnedTask(2, 'Add pause reason')]
            });
            await renderSection();

            fireEvent.change(screen.getByPlaceholderText('Search projects & tasks'), {
                target: { value: 'drift' }
            });

            expect(screen.getByRole('button', { name: /^Fix timer drift/ })).toBeInTheDocument();
            expect(
                screen.queryByRole('button', { name: /^Add pause reason/ })
            ).not.toBeInTheDocument();
        });

        it('steps aside when no pinned task matches the search', async () => {
            mockApi({ tasks: [pinnedTask(1, 'Fix timer drift')] });
            await renderSection();

            fireEvent.change(screen.getByPlaceholderText('Search projects & tasks'), {
                target: { value: 'nothing' }
            });

            expect(screen.queryByRole('heading', { name: /today/i })).not.toBeInTheDocument();
        });

        it('tells the member when the plan could not be saved', async () => {
            mockApi({
                tasks: [pinnedTask(1, 'Fix timer drift')],
                setPinned: vi
                    .fn()
                    .mockResolvedValue({ ok: false, error: { code: 'network_error' } })
            });
            await renderSection();

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: 'Unpin Fix timer drift' }));
            });

            expect(screen.getByRole('status')).toHaveTextContent(
                "Couldn't update your plan. Try again."
            );
            expect(screen.getByRole('button', { name: /^Fix timer drift/ })).toBeInTheDocument();
        });

        it('shows the empty card again once the last task is unpinned', async () => {
            mockApi({ tasks: [pinnedTask(1, 'Fix timer drift', { trackedSecondsToday: 600 })] });
            await renderSection();

            fireEvent.click(screen.getByRole('button', { name: 'Unpin Fix timer drift' }));

            expect(screen.getByText('Pin an item to plan it')).toBeInTheDocument();
            expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/^today$/i);
        });

        it('keeps tracking untouched when the tracked task is unpinned', async () => {
            mockApi({
                tasks: [pinnedTask(1, 'Fix timer drift')],
                tracking: {
                    sessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
                    organizationSlug: 'acme',
                    task: { id: 1, title: 'Fix timer drift', projectName: 'Mobile App' },
                    status: 'running',
                    startedAt: new Date().toISOString(),
                    durationMs: 0,
                    runningSince: Date.now(),
                    syncState: 'synced',
                    dailyBaselineMs: 0
                }
            });
            window.api.tracking.pause = vi.fn();
            await renderSection();

            fireEvent.click(screen.getByRole('button', { name: 'Unpin Fix timer drift' }));

            expect(window.api.tracking.switchTask).not.toHaveBeenCalled();
            expect(window.api.tracking.pause).not.toHaveBeenCalled();
        });
    });

    describe('drag and drop (DTT-165)', () => {
        const recentTask = (id, title) => ({
            id,
            title,
            project: { id: 7, name: 'Mobile App' },
            trackedSecondsToday: 0,
            lastTrackedAt: new Date().toISOString(),
            pinnedToday: false
        });

        beforeEach(() => localStorage.clear());
        afterEach(() => localStorage.clear());

        async function renderWithRecent() {
            const result = render(
                <WithTimerWorkspace>
                    <SidebarSearch />
                    <TodaySection />
                    <RecentlyTimedSection />
                </WithTimerWorkspace>
            );

            await act(async () => {});
            await act(async () => {});

            return result;
        }

        function rowById(container, rowId) {
            return container.querySelector(`[data-row-id="${rowId}"]`);
        }

        function todayIds(container) {
            return [...container.querySelectorAll('[data-row-id^="today:"]')].map((element) =>
                Number(element.getAttribute('data-row-id').split(':')[1])
            );
        }

        function dragOverAt(element, clientY) {
            vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({ top: 0, height: 40 });
            const event = createEvent.dragOver(element);
            Object.defineProperty(event, 'clientY', { value: clientY });
            fireEvent(element, event);

            return event;
        }

        function startDrag(element) {
            fireEvent.dragStart(element, { dataTransfer: { setData: vi.fn() } });
        }

        it('pins a task dropped on the empty card, outlining the card while it hovers', async () => {
            mockApi({ tasks: [recentTask(3, 'Notion sync')] });
            const { container } = await renderWithRecent();
            const card = screen.getByText('Pin an item to plan it').parentElement;

            startDrag(rowById(container, 'recent:3'));
            fireEvent.dragOver(card);

            expect(screen.getByTestId('today-drop-outline')).toBeInTheDocument();

            fireEvent.drop(card);

            expect(window.api.tasks.setPinned).toHaveBeenCalledWith('acme', 3, true);
            expect(todayIds(container)).toEqual([3]);
        });

        it('pins a task dropped between Today rows at that spot', async () => {
            mockApi({
                tasks: [
                    pinnedTask(1, 'Fix timer drift'),
                    pinnedTask(2, 'Add pause reason'),
                    recentTask(3, 'Notion sync')
                ]
            });
            const { container } = await renderWithRecent();

            startDrag(rowById(container, 'recent:3'));
            dragOverAt(rowById(container, 'today:2'), 5);

            expect(screen.getByTestId('drop-line-before')).toBeInTheDocument();

            fireEvent.drop(rowById(container, 'today:2'));

            expect(todayIds(container)).toEqual([1, 3, 2]);
            expect(window.api.tasks.setPinned).toHaveBeenCalledWith('acme', 3, true);
        });

        it('reorders a pinned task and keeps the order for the day', async () => {
            mockApi({
                tasks: [pinnedTask(1, 'Fix timer drift'), pinnedTask(2, 'Add pause reason')]
            });
            const { container } = await renderWithRecent();

            startDrag(rowById(container, 'today:2'));

            expect(container.querySelector('[data-testid="drag-placeholder"]')).not.toBeNull();

            dragOverAt(rowById(container, 'today:1'), 5);
            fireEvent.drop(rowById(container, 'today:1'));

            expect(todayIds(container)).toEqual([2, 1]);
            expect(window.api.tasks.setPinned).not.toHaveBeenCalled();
            expect(JSON.parse(localStorage.getItem('chronos-today-order:acme')).taskIds).toEqual([
                2, 1
            ]);
        });

        it('changes nothing when the drag ends without a drop', async () => {
            mockApi({
                tasks: [pinnedTask(1, 'Fix timer drift'), recentTask(3, 'Notion sync')]
            });
            const { container } = await renderWithRecent();

            startDrag(rowById(container, 'recent:3'));
            dragOverAt(rowById(container, 'today:1'), 5);
            fireEvent.dragEnd(rowById(container, 'recent:3'));

            expect(todayIds(container)).toEqual([1]);
            expect(window.api.tasks.setPinned).not.toHaveBeenCalled();
            expect(screen.queryByTestId('drop-line-before')).not.toBeInTheDocument();
        });

        it('ignores drags that did not start in the app', async () => {
            mockApi({ tasks: [pinnedTask(1, 'Fix timer drift')] });
            const { container } = await renderWithRecent();

            expect(dragOverAt(rowById(container, 'today:1'), 5).defaultPrevented).toBe(false);
        });

        it('turns dragging off while searching', async () => {
            mockApi({ tasks: [pinnedTask(1, 'Fix timer drift')] });
            const { container } = await renderWithRecent();

            fireEvent.change(screen.getByPlaceholderText('Search projects & tasks'), {
                target: { value: 'drift' }
            });

            expect(rowById(container, 'today:1')).not.toHaveAttribute('draggable', 'true');
            expect(container.querySelector('[data-testid="drag-grip"]')).toBeNull();
        });
    });
});
