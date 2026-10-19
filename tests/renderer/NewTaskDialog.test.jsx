import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import NewTaskDialog from '@/renderer/components/sidebar/NewTaskDialog';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];
const PROJECTS = [
    { id: 7, name: 'Chronos' },
    { id: 3, name: 'Internal' }
];
const CREATED = {
    id: 9,
    title: 'Pair with Ana',
    project: { id: 7, name: 'Chronos' },
    trackedSecondsToday: 0,
    lastTrackedAt: null,
    requestedBy: null,
    pinnedToday: true
};

function mockApi({ projectsList, create } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        projects: {
            list: projectsList ?? vi.fn().mockResolvedValue({ ok: true, projects: PROJECTS })
        },
        tasks: {
            list: vi.fn().mockResolvedValue({ ok: true, tasks: [] }),
            setPinned: vi.fn(),
            create: create ?? vi.fn().mockResolvedValue({ ok: true, task: CREATED })
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            onStateChanged: vi.fn(() => () => {})
        }
    };
}

function Opener() {
    const { newTask, taskList } = useTimerWorkspace();

    return (
        <>
            <button type="button" onClick={() => newTask.openNewTask()}>
                open
            </button>
            <button type="button" onClick={() => newTask.openNewTask('zzz', true)}>
                open from search
            </button>
            <button type="button" onClick={() => taskList.onSearchChange('zzz')}>
                search zzz
            </button>
            <span data-testid="search">{taskList.search}</span>
        </>
    );
}

async function renderDialog() {
    render(
        <WithTimerWorkspace>
            <Opener />
            <NewTaskDialog />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});
}

async function open(name = 'open') {
    await act(async () => fireEvent.click(screen.getByRole('button', { name })));
    await act(async () => {});
}

function dialog() {
    return screen.getByRole('dialog');
}

function nameField() {
    return within(dialog()).getByLabelText(/task name/i);
}

async function chooseProject(name) {
    const trigger = within(dialog()).getByRole('combobox', { name: /project/i });

    await act(async () => fireEvent.keyDown(trigger, { key: 'Enter' }));
    await act(async () => fireEvent.click(screen.getByRole('option', { name })));
}

async function submit() {
    await act(async () =>
        fireEvent.click(within(dialog()).getByRole('button', { name: 'Create task' }))
    );
}

describe('NewTaskDialog', () => {
    beforeAll(() => {
        Element.prototype.hasPointerCapture ??= () => false;
        Element.prototype.releasePointerCapture ??= () => {};
        Element.prototype.setPointerCapture ??= () => {};
    });

    beforeEach(() => localStorage.clear());

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.clear();
    });

    it('stays closed until opened', async () => {
        mockApi();
        await renderDialog();

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(window.api.projects.list).not.toHaveBeenCalled();
    });

    it('opens with every field, the name focused and Assign to me checked', async () => {
        mockApi();
        await renderDialog();
        await open();

        expect(within(dialog()).getByRole('heading', { name: 'New task' })).toBeInTheDocument();
        expect(
            within(dialog()).getByText("It will be pinned to today's plan.")
        ).toBeInTheDocument();
        expect(nameField()).toHaveFocus();
        expect(within(dialog()).getByRole('combobox', { name: /project/i })).toBeInTheDocument();
        expect(within(dialog()).getByLabelText(/description/i)).toBeInTheDocument();
        expect(within(dialog()).getByRole('checkbox', { name: 'Assign to me' })).toBeChecked();
        expect(within(dialog()).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(within(dialog()).getByRole('button', { name: 'Create task' })).toBeInTheDocument();
    });

    it('opens as a side panel that slides in from the right (DTT-204)', async () => {
        mockApi();
        await renderDialog();
        await open();

        expect(dialog()).toHaveAttribute('data-slot', 'sheet-content');
        expect(dialog()).toHaveAttribute('data-side', 'right');
    });

    it.each([
        ['Escape', () => fireEvent.keyDown(document.activeElement, { key: 'Escape' })],
        ['Close', () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Close' }))],
        ['Cancel', () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }))]
    ])('closes on %s without creating anything (DTT-204)', async (_label, dismiss) => {
        mockApi();
        await renderDialog();
        await open();

        await act(async () => dismiss());

        await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(window.api.tasks.create).not.toHaveBeenCalled();
    });

    it('lists the projects Chronos returns, in order', async () => {
        mockApi();
        await renderDialog();
        await open();

        await act(async () =>
            fireEvent.keyDown(within(dialog()).getByRole('combobox', { name: /project/i }), {
                key: 'Enter'
            })
        );

        expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
            'Chronos',
            'Internal'
        ]);
    });

    it('creates the task with the chosen project and closes', async () => {
        mockApi();
        await renderDialog();
        await open();

        fireEvent.change(nameField(), { target: { value: 'Pair with Ana' } });
        await chooseProject('Chronos');
        fireEvent.change(within(dialog()).getByLabelText(/description/i), {
            target: { value: 'Repro first' }
        });
        await submit();

        expect(window.api.tasks.create).toHaveBeenCalledWith('acme', {
            title: 'Pair with Ana',
            projectId: 7,
            description: 'Repro first',
            assignToMe: true
        });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('sends assignToMe false when the box is unchecked', async () => {
        mockApi();
        await renderDialog();
        await open();

        fireEvent.change(nameField(), { target: { value: 'Pair with Ana' } });
        await chooseProject('Chronos');
        fireEvent.click(within(dialog()).getByRole('checkbox', { name: 'Assign to me' }));
        await submit();

        expect(window.api.tasks.create).toHaveBeenCalledWith(
            'acme',
            expect.objectContaining({ assignToMe: false })
        );
    });

    it('submits on Enter in the name field', async () => {
        mockApi();
        await renderDialog();
        await open();

        fireEvent.change(nameField(), { target: { value: 'Pair with Ana' } });
        await chooseProject('Chronos');
        await act(async () => fireEvent.submit(nameField().closest('form')));

        expect(window.api.tasks.create).toHaveBeenCalledTimes(1);
    });

    it('says when there are no projects to choose from', async () => {
        mockApi({ projectsList: vi.fn().mockResolvedValue({ ok: true, projects: [] }) });
        await renderDialog();
        await open();

        expect(within(dialog()).getByText('No projects available.')).toBeInTheDocument();
    });

    it('offers a retry when the projects cannot be loaded', async () => {
        const projectsList = vi
            .fn()
            .mockResolvedValueOnce({ ok: false, error: { code: 'network_error' } })
            .mockResolvedValue({ ok: true, projects: PROJECTS });
        mockApi({ projectsList });
        await renderDialog();
        await open();

        expect(within(dialog()).getByText("Couldn't load your projects.")).toBeInTheDocument();

        await act(async () =>
            fireEvent.click(within(dialog()).getByRole('button', { name: 'Try again' }))
        );

        expect(projectsList).toHaveBeenCalledTimes(2);
        expect(within(dialog()).queryByText("Couldn't load your projects.")).toBeNull();
    });

    describe('validation and cancel', () => {
        it('explains what is missing and creates nothing', async () => {
            mockApi();
            await renderDialog();
            await open();

            fireEvent.change(nameField(), { target: { value: '   ' } });
            await submit();

            expect(within(dialog()).getByText('Enter a task name.')).toBeInTheDocument();
            expect(
                within(dialog()).getByText('Choose a project for this task.')
            ).toBeInTheDocument();
            expect(nameField()).toHaveAttribute('aria-invalid', 'true');
            expect(window.api.tasks.create).not.toHaveBeenCalled();
        });

        it('clears an error once the field is fixed', async () => {
            mockApi();
            await renderDialog();
            await open();
            await submit();

            fireEvent.change(nameField(), { target: { value: 'Pair with Ana' } });
            await chooseProject('Chronos');

            expect(within(dialog()).queryByText('Enter a task name.')).toBeNull();
            expect(within(dialog()).queryByText('Choose a project for this task.')).toBeNull();
        });

        it.each([
            [
                'Cancel',
                async () =>
                    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
            ],
            ['Escape', async () => fireEvent.keyDown(dialog(), { key: 'Escape' })]
        ])('closes on %s without creating anything', async (_label, close) => {
            mockApi();
            await renderDialog();
            await open();

            fireEvent.change(nameField(), { target: { value: 'Pair with Ana' } });
            await act(close);

            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(window.api.tasks.create).not.toHaveBeenCalled();
        });

        it('starts empty every time it opens', async () => {
            mockApi();
            await renderDialog();
            await open();

            fireEvent.change(nameField(), { target: { value: 'Draft' } });
            fireEvent.click(within(dialog()).getByRole('checkbox', { name: 'Assign to me' }));
            await act(async () =>
                fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
            );
            await open();

            expect(nameField()).toHaveValue('');
            expect(within(dialog()).getByRole('checkbox', { name: 'Assign to me' })).toBeChecked();
        });

        it('caps the name and the description at the Chronos limits', async () => {
            mockApi();
            await renderDialog();
            await open();

            expect(nameField()).toHaveAttribute('maxLength', '255');
            expect(within(dialog()).getByLabelText(/description/i)).toHaveAttribute(
                'maxLength',
                '1000'
            );
        });

        it('creates one task even when Create task is clicked twice', async () => {
            const create = vi.fn().mockReturnValue(new Promise(() => {}));
            mockApi({ create });
            await renderDialog();
            await open();

            fireEvent.change(nameField(), { target: { value: 'Pair with Ana' } });
            await chooseProject('Chronos');
            await submit();

            expect(within(dialog()).getByRole('button', { name: 'Create task' })).toBeDisabled();

            await submit();

            expect(create).toHaveBeenCalledTimes(1);
        });

        it('keeps the input and explains when saving fails', async () => {
            mockApi({
                create: vi.fn().mockResolvedValue({ ok: false, error: { code: 'network_error' } })
            });
            await renderDialog();
            await open();

            fireEvent.change(nameField(), { target: { value: 'Pair with Ana' } });
            await chooseProject('Chronos');
            await submit();

            expect(within(dialog()).getByRole('alert')).toHaveTextContent(
                "Couldn't create the task. Try again."
            );
            expect(nameField()).toHaveValue('Pair with Ana');
            expect(within(dialog()).getByRole('button', { name: 'Create task' })).toBeEnabled();
        });

        it('shows the Chronos message under the project it rejected', async () => {
            mockApi({
                create: vi.fn().mockResolvedValue({
                    ok: false,
                    error: {
                        code: 'validation_failed',
                        fields: { projectId: 'The selected project is not available.' }
                    }
                })
            });
            await renderDialog();
            await open();

            fireEvent.change(nameField(), { target: { value: 'Pair with Ana' } });
            await chooseProject('Chronos');
            await submit();

            expect(
                within(dialog()).getByText('The selected project is not available.')
            ).toBeInTheDocument();
            expect(within(dialog()).queryByRole('alert')).toBeNull();
        });
    });

    describe('opened from a search', () => {
        it('clears the search once the task is created', async () => {
            mockApi();
            await renderDialog();

            await act(async () =>
                fireEvent.click(screen.getByRole('button', { name: 'search zzz' }))
            );
            await open('open from search');

            expect(nameField()).toHaveValue('zzz');

            await chooseProject('Chronos');
            await submit();

            expect(screen.getByTestId('search').textContent).toBe('');
        });

        it('keeps the search when cancelled', async () => {
            mockApi();
            await renderDialog();

            await act(async () =>
                fireEvent.click(screen.getByRole('button', { name: 'search zzz' }))
            );
            await open('open from search');
            await act(async () =>
                fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
            );

            expect(screen.getByTestId('search').textContent).toBe('zzz');
        });
    });
});
