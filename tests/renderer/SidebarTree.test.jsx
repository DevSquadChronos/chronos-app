import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NewTaskDialog from '@/renderer/components/sidebar/NewTaskDialog';
import SidebarSearch from '@/renderer/components/sidebar/SidebarSearch';
import SidebarTree from '@/renderer/components/sidebar/SidebarTree';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];
const TASKS = [
    {
        id: 501,
        title: 'Offline sync',
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0
    },
    {
        id: 502,
        title: 'Push notifications',
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0
    },
    {
        id: 503,
        title: 'Dark mode audit',
        project: { id: 9, name: 'Atlas Redesign' },
        trackedSecondsToday: 0
    }
];

function mockApi({ tasksResult, tasksList } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: {
            list: tasksList ?? vi.fn().mockResolvedValue(tasksResult ?? { ok: true, tasks: TASKS })
        },
        tracking: {
            start: vi.fn().mockReturnValue(new Promise(() => {})),
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            onStateChanged: vi.fn(() => () => {})
        }
    };
}

function NavigateDownProbe() {
    const { taskSelection } = useTimerWorkspace();

    return (
        <button type="button" onClick={() => taskSelection.navigateTask('down')}>
            Next task
        </button>
    );
}

async function renderTree() {
    const result = render(
        <WithTimerWorkspace>
            <NavigateDownProbe />
            <SidebarSearch />
            <SidebarTree />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});

    return result;
}

describe('SidebarTree', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('lists every project, all collapsed by default', async () => {
        mockApi();
        await renderTree();

        expect(screen.getByRole('button', { name: /Mobile App/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Atlas Redesign/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    it('heads the project list with a section label', async () => {
        mockApi();
        await renderTree();

        expect(screen.getByText(/^projects$/i)).toBeInTheDocument();
    });

    it('counts the projects it lists next to the section label', async () => {
        mockApi();
        await renderTree();

        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/projects· 2$/i);

        fireEvent.change(screen.getByPlaceholderText('Search projects & tasks'), {
            target: { value: 'dark mode' }
        });

        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/projects· 1$/i);
    });

    it('hides the section label when there is nothing to list', async () => {
        mockApi({ tasksResult: { ok: true, tasks: [] } });
        await renderTree();

        expect(screen.queryByText(/^projects$/i)).not.toBeInTheDocument();
    });

    it('expands a project in place when its row is clicked', async () => {
        mockApi();
        await renderTree();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
    });

    it('keeps the previously expanded project open when another is opened', async () => {
        mockApi();
        await renderTree();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));
        fireEvent.click(screen.getByRole('button', { name: /Atlas Redesign/ }));

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
    });

    it('collapsing one project leaves the others open', async () => {
        mockApi();
        await renderTree();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));
        fireEvent.click(screen.getByRole('button', { name: /Atlas Redesign/ }));
        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
    });

    it('restores the expanded projects after the search is cleared', async () => {
        mockApi();
        await renderTree();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        const search = screen.getByPlaceholderText(/search projects & tasks/i);
        fireEvent.change(search, { target: { value: 'atlas' } });
        fireEvent.change(search, { target: { value: '' } });

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Dark mode audit' })).not.toBeInTheDocument();
    });

    it('expands a collapsed project when navigation selects one of its tasks, keeping others open', async () => {
        mockApi();
        await renderTree();

        fireEvent.click(screen.getByRole('button', { name: /Atlas Redesign/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Next task' }));

        expect(screen.getByRole('button', { name: 'Offline sync' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
    });

    it('re-expands a manually collapsed project when navigation moves to another of its tasks', async () => {
        mockApi();
        await renderTree();

        fireEvent.click(screen.getByRole('button', { name: 'Next task' }));
        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Next task' }));

        expect(screen.getByRole('button', { name: 'Push notifications' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
    });

    it('collapses a project again on a second click', async () => {
        mockApi();
        await renderTree();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));
        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    it('marks the picked task as selected', async () => {
        mockApi();
        await renderTree();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Offline sync' }));

        expect(screen.getByRole('button', { name: 'Offline sync' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
    });

    it('shows every matching project fully expanded while searching', async () => {
        mockApi();
        await renderTree();

        fireEvent.change(screen.getByPlaceholderText(/search projects & tasks/i), {
            target: { value: 'mobile' }
        });

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Push notifications' })).toBeInTheDocument();
    });

    describe('collapsing while searching (DTT-187)', () => {
        function search(term) {
            fireEvent.change(screen.getByPlaceholderText(/search projects & tasks/i), {
                target: { value: term }
            });
        }

        it('collapses only the clicked matching project, and expands it again on a second click', async () => {
            mockApi();
            await renderTree();

            search('o');

            expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

            expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

            expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        });

        it('expands every match again when the search term changes', async () => {
            mockApi();
            await renderTree();

            search('o');
            fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));
            search('of');

            expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();

            search('o');

            expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        });

        it('restores the expanded project from before the search once it is cleared', async () => {
            mockApi();
            await renderTree();

            fireEvent.click(screen.getByRole('button', { name: /Atlas Redesign/ }));
            search('o');
            fireEvent.click(screen.getByRole('button', { name: /Atlas Redesign/ }));
            search('');

            expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
        });
    });

    it('offers to create the searched-for task when nothing matches (DTT-167)', async () => {
        mockApi();
        await renderTree();

        fireEvent.change(screen.getByPlaceholderText(/search projects & tasks/i), {
            target: { value: '  zzz  ' }
        });

        expect(screen.getByText('No tasks found')).toBeInTheDocument();
        expect(screen.getByText('Create “zzz” as a new task.')).toBeInTheDocument();
        expect(screen.queryByText(/no results match/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/press enter/i)).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Create task' })).toBeInTheDocument();
    });

    it('opens the New task window pre-filled when the create line is clicked (DTT-167)', async () => {
        mockApi();
        window.api.projects = { list: vi.fn().mockResolvedValue({ ok: true, projects: [] }) };
        render(
            <WithTimerWorkspace>
                <SidebarSearch />
                <SidebarTree />
                <NewTaskDialog />
            </WithTimerWorkspace>
        );
        await act(async () => {});
        await act(async () => {});

        fireEvent.change(screen.getByPlaceholderText(/search projects & tasks/i), {
            target: { value: 'zzz' }
        });
        await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create task' })));

        expect(screen.getByRole('dialog', { name: 'New task' })).toBeInTheDocument();
        expect(screen.getByLabelText(/task name/i)).toHaveValue('zzz');
    });

    it('shows the search term as plain text (DTT-167)', async () => {
        mockApi();
        await renderTree();

        fireEvent.change(screen.getByPlaceholderText(/search projects & tasks/i), {
            target: { value: '<b>bold</b>' }
        });

        expect(screen.getByText('Create “<b>bold</b>” as a new task.')).toBeInTheDocument();
        expect(document.querySelector('b')).toBeNull();
    });

    it('renders a loading skeleton while the list is pending', async () => {
        mockApi({ tasksList: vi.fn(() => new Promise(() => {})) });
        await renderTree();

        expect(screen.getByRole('status', { name: /loading projects/i })).toBeInTheDocument();
    });

    it('directs the member to their Product Manager or Owner when they are on no project', async () => {
        mockApi({ tasksResult: { ok: true, tasks: [] } });
        await renderTree();

        const empty = screen.getByText(/not on any project with tasks/i);

        expect(empty.textContent).toMatch(/product manager/i);
        expect(empty.textContent).toMatch(/owner/i);
    });

    it('says access is gone when the organization is refused', async () => {
        mockApi({ tasksResult: { ok: false, error: { code: 'forbidden' } } });
        await renderTree();

        expect(screen.getByText(/no longer have access to this organization/i)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
    });

    it('renders an error state with a retry control', async () => {
        mockApi({ tasksResult: { ok: false, error: { code: 'network_error' } } });
        await renderTree();

        fireEvent.click(screen.getByRole('button', { name: /try again/i }));

        await vi.waitFor(() => expect(window.api.tasks.list).toHaveBeenCalledTimes(2));
    });
});
