import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import WorkspaceToasts from '@/renderer/components/timer/WorkspaceToasts';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];

function planTask(id, overrides = {}) {
    return {
        id,
        title: `Task ${id}`,
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0,
        lastTrackedAt: null,
        requestedBy: null,
        pinnedToday: false,
        ...overrides
    };
}

const TASKS = [
    planTask(1),
    planTask(2),
    planTask(3),
    planTask(4),
    planTask(5, { pinnedToday: true })
];

function mockApi({ setPinned, create } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: {
            list: vi.fn().mockResolvedValue({ ok: true, tasks: TASKS }),
            setPinned:
                setPinned ??
                vi.fn((_slug, taskId, pinned) =>
                    Promise.resolve({ ok: true, taskId, pinnedToday: pinned })
                ),
            create:
                create ??
                vi.fn().mockResolvedValue({ ok: true, task: planTask(9, { pinnedToday: true }) })
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            onStateChanged: vi.fn(() => () => {})
        }
    };
}

function Probe() {
    const { todayPlan, taskList, newTask } = useTimerWorkspace();
    const find = (id) => taskList.tasks.find((task) => task.id === id);

    return (
        <>
            {[1, 2, 3, 4, 5].map((id) => (
                <button key={id} type="button" onClick={() => todayPlan.togglePin(find(id))}>
                    toggle {id}
                </button>
            ))}
            <button
                type="button"
                onClick={() => newTask.create({ title: 'New', projectId: 7, assignToMe: true })}
            >
                create
            </button>
            <WorkspaceToasts />
        </>
    );
}

async function renderProbe(props) {
    mockApi(props);

    render(
        <WithTimerWorkspace>
            <Probe />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});
}

async function click(name) {
    await act(async () => fireEvent.click(screen.getByRole('button', { name })));
}

describe('WorkspaceToasts (DTT-204)', () => {
    beforeEach(() => localStorage.clear());

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.clear();
    });

    it('confirms a pin', async () => {
        await renderProbe();

        await click('toggle 1');

        expect(await screen.findByText('Pinned to today')).toBeInTheDocument();
    });

    it('confirms an unpin', async () => {
        await renderProbe();

        await click('toggle 5');

        expect(await screen.findByText('Unpinned')).toBeInTheDocument();
    });

    it('stays quiet when a pin fails', async () => {
        await renderProbe({
            setPinned: vi.fn().mockResolvedValue({ ok: false, error: { code: 'network_error' } })
        });

        await click('toggle 1');

        expect(screen.queryByText('Pinned to today')).not.toBeInTheDocument();
    });

    it('confirms a created task', async () => {
        await renderProbe();

        await click('create');

        expect(await screen.findByText('Task created and pinned')).toBeInTheDocument();
    });

    it('stays quiet when creating fails', async () => {
        await renderProbe({
            create: vi.fn().mockResolvedValue({ ok: false, error: { code: 'unknown_error' } })
        });

        await click('create');

        expect(screen.queryByText('Task created and pinned')).not.toBeInTheDocument();
    });

    it('shows at most three at a time', async () => {
        await renderProbe();

        await click('toggle 1');
        await click('toggle 2');
        await click('toggle 3');
        await click('toggle 4');

        expect(screen.getAllByText('Pinned to today')).toHaveLength(3);
    });

    it('closes a toast from its Dismiss button', async () => {
        await renderProbe();

        await click('toggle 1');
        await click('Dismiss');

        await vi.waitFor(() =>
            expect(screen.queryByText('Pinned to today')).not.toBeInTheDocument()
        );
    });
});
