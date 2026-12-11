import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import TimeboxSheet from '@/renderer/components/timer/TimeboxSheet';
import ToastStack from '@/renderer/components/toast/ToastStack';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { WithTimerWorkspace } from './test-utils/providers';

const MINUTE_S = 60;
const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];

function task(overrides = {}) {
    return {
        id: 42,
        title: 'Design system audit',
        project: { id: 7, name: 'Website' },
        trackedSecondsToday: 106 * MINUTE_S,
        trackedSecondsAllTime: 726 * MINUTE_S,
        lastTrackedAt: null,
        requestedBy: null,
        pinnedToday: false,
        timebox: null,
        ...overrides
    };
}

function timebox(overrides = {}) {
    return {
        taskId: 42,
        limitSeconds: 180 * MINUTE_S,
        counts: 'today',
        onLimit: 'notify',
        warnBeforeLimit: true,
        warningSent: false,
        limitSent: false,
        ...overrides
    };
}

const PINNED = task({ id: 7, title: 'Sprint retro notes', pinnedToday: true });

function mockApi({ tasks = [task(), PINNED], create, update, remove } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: {
            list: vi.fn().mockResolvedValue({ ok: true, tasks }),
            setPinned: vi.fn()
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            onStateChanged: vi.fn(() => () => {})
        },
        timebox: {
            create: create ?? vi.fn().mockResolvedValue({ ok: true, timebox: timebox() }),
            update:
                update ??
                vi
                    .fn()
                    .mockResolvedValue({ ok: true, timebox: timebox({ limitSeconds: 240 * 60 }) }),
            remove: remove ?? vi.fn().mockResolvedValue({ ok: true, taskId: 42 }),
            onAlert: vi.fn(() => () => {})
        }
    };
}

function Opener() {
    const { timebox: slice, taskList } = useTimerWorkspace();

    return (
        <>
            <button type="button" onClick={() => slice.open(42)}>
                open
            </button>
            <span data-testid="timebox">
                {JSON.stringify(taskList.tasks.find((t) => t.id === 42)?.timebox ?? null)}
            </span>
        </>
    );
}

async function renderSheet() {
    render(
        <WithTimerWorkspace>
            <Opener />
            <TimeboxSheet />
            <ToastStack />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'open' })));
}

function sheet() {
    return screen.getByRole('dialog');
}

async function choose(label, option) {
    const trigger = within(sheet()).getByRole('combobox', { name: label });

    await act(async () => fireEvent.keyDown(trigger, { key: 'Enter' }));
    await act(async () => fireEvent.click(screen.getByRole('option', { name: option })));
}

async function pick(name) {
    await act(async () => fireEvent.click(within(sheet()).getByRole('radio', { name })));
}

async function click(name) {
    await act(async () => fireEvent.click(within(sheet()).getByRole('button', { name })));
}

describe('TimeboxSheet', () => {
    beforeAll(() => {
        Element.prototype.hasPointerCapture ??= () => false;
        Element.prototype.releasePointerCapture ??= () => {};
        Element.prototype.setPointerCapture ??= () => {};
    });

    beforeEach(() => localStorage.clear());

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    describe('set mode', () => {
        it('opens with the prototype copy and defaults', async () => {
            mockApi();
            await renderSheet();

            expect(within(sheet()).getByRole('heading', { name: 'Set timebox' })).toBeVisible();
            expect(sheet()).toHaveTextContent(
                'Get a desktop notification when a task reaches the time you gave it. Only you see it.'
            );
            expect(within(sheet()).getByRole('combobox', { name: /task/i })).toHaveTextContent(
                'Design system audit · Website'
            );
            expect(within(sheet()).getByRole('combobox', { name: /timebox/i })).toHaveTextContent(
                '1h'
            );
            expect(within(sheet()).getByRole('radio', { name: 'Today' })).toHaveAttribute(
                'data-state',
                'on'
            );
            expect(within(sheet()).getByRole('radio', { name: 'Notify me' })).toBeChecked();
            expect(
                within(sheet()).getByRole('checkbox', { name: 'Notify me 10 minutes before' })
            ).toBeChecked();
            expect(within(sheet()).queryByRole('button', { name: /remove timebox/i })).toBeNull();
            expect(within(sheet()).getByRole('button', { name: 'Set timebox' })).toBeEnabled();
        });

        it('lists pinned tasks first, labelled with their project', async () => {
            mockApi();
            await renderSheet();

            await act(async () =>
                fireEvent.keyDown(within(sheet()).getByRole('combobox', { name: /task/i }), {
                    key: 'Enter'
                })
            );

            expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
                'Sprint retro notes · Website',
                'Design system audit · Website'
            ]);
        });

        it('offers the prototype durations', async () => {
            mockApi();
            await renderSheet();

            await act(async () =>
                fireEvent.keyDown(within(sheet()).getByRole('combobox', { name: /timebox/i }), {
                    key: 'Enter'
                })
            );

            expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
                '15m',
                '30m',
                '45m',
                '1h',
                '1h 30m',
                '2h',
                '3h',
                '4h',
                '6h',
                '8h'
            ]);
        });

        it('switches hints and the footer with what counts', async () => {
            mockApi();
            await renderSheet();

            expect(sheet()).toHaveTextContent('Starts again from zero each day.');
            expect(sheet()).toHaveTextContent('1h 46m tracked today');

            await pick('All time');

            expect(sheet()).toHaveTextContent('Includes every entry on this task.');
            expect(sheet()).toHaveTextContent('12h 6m tracked in total');
        });

        it('warns when the task is already past the limit', async () => {
            mockApi();
            await renderSheet();

            await choose(/timebox/i, '3h');
            expect(sheet()).toHaveTextContent('Tracked time on this task counts toward it.');

            await choose(/timebox/i, '1h 30m');

            expect(sheet()).toHaveTextContent(
                'This task is already past it. You will be notified as soon as you save.'
            );
        });

        it('creates the timebox, closes and confirms', async () => {
            mockApi();
            await renderSheet();

            await choose(/timebox/i, '3h');
            await pick('Notify me and pause the timer');
            await act(async () =>
                fireEvent.click(
                    within(sheet()).getByRole('checkbox', { name: 'Notify me 10 minutes before' })
                )
            );
            await click('Set timebox');

            expect(window.api.timebox.create).toHaveBeenCalledWith('acme', 42, {
                limitSeconds: 10800,
                counts: 'today',
                onLimit: 'notify_and_pause',
                warnBeforeLimit: false
            });
            expect(screen.queryByRole('dialog')).toBeNull();
            expect(screen.getByRole('status')).toHaveTextContent('Timebox set · 3h');
            expect(screen.getByTestId('timebox')).toHaveTextContent('"limitSeconds":10800');
        });

        it('shows server field messages under their fields', async () => {
            mockApi({
                create: vi.fn().mockResolvedValue({
                    ok: false,
                    error: {
                        code: 'validation_failed',
                        fields: {
                            limitSeconds: 'Too long.',
                            taskId: 'This task already has a timebox.'
                        }
                    }
                })
            });
            await renderSheet();

            await click('Set timebox');

            expect(sheet()).toHaveTextContent('Too long.');
            expect(sheet()).toHaveTextContent('This task already has a timebox.');
            expect(within(sheet()).getByRole('combobox', { name: /timebox/i })).toHaveAttribute(
                'aria-invalid',
                'true'
            );
        });

        it('shows a generic error when saving fails', async () => {
            mockApi({
                create: vi.fn().mockResolvedValue({ ok: false, error: { code: 'network_error' } })
            });
            await renderSheet();

            await click('Set timebox');

            expect(within(sheet()).getByRole('alert')).toHaveTextContent(
                "Couldn't save the timebox. Try again."
            );
        });

        it('blocks closing while saving', async () => {
            let finish;
            mockApi({ create: vi.fn(() => new Promise((resolve) => (finish = resolve))) });
            await renderSheet();

            await click('Set timebox');
            expect(within(sheet()).getByRole('button', { name: 'Set timebox' })).toBeDisabled();

            await act(async () => fireEvent.keyDown(sheet(), { key: 'Escape' }));
            expect(screen.getByRole('dialog')).toBeInTheDocument();

            await act(async () => finish({ ok: true, timebox: timebox() }));
        });
    });

    describe('edit mode', () => {
        it('pre-fills the existing timebox and offers removal', async () => {
            mockApi({
                tasks: [
                    task({
                        timebox: timebox({
                            limitSeconds: 50 * 60,
                            counts: 'all_time',
                            onLimit: 'notify_and_pause',
                            warnBeforeLimit: false
                        })
                    }),
                    PINNED
                ]
            });
            await renderSheet();

            expect(within(sheet()).getByRole('heading', { name: 'Edit timebox' })).toBeVisible();
            expect(within(sheet()).getByRole('combobox', { name: /timebox/i })).toHaveTextContent(
                '50m'
            );
            expect(within(sheet()).getByRole('radio', { name: 'All time' })).toHaveAttribute(
                'data-state',
                'on'
            );
            expect(
                within(sheet()).getByRole('radio', { name: 'Notify me and pause the timer' })
            ).toBeChecked();
            expect(
                within(sheet()).getByRole('checkbox', { name: 'Notify me 10 minutes before' })
            ).not.toBeChecked();
            expect(within(sheet()).getByRole('button', { name: 'Remove timebox' })).toBeVisible();
            expect(within(sheet()).getByRole('button', { name: 'Save timebox' })).toBeVisible();
        });

        it('saves with update and confirms', async () => {
            mockApi({ tasks: [task({ timebox: timebox() }), PINNED] });
            await renderSheet();

            await choose(/timebox/i, '4h');
            await click('Save timebox');

            expect(window.api.timebox.update).toHaveBeenCalledWith('acme', 42, {
                limitSeconds: 14400,
                counts: 'today',
                onLimit: 'notify',
                warnBeforeLimit: true
            });
            expect(window.api.timebox.create).not.toHaveBeenCalled();
            expect(screen.getByRole('status')).toHaveTextContent('Timebox updated');
        });

        it('removes the timebox and confirms', async () => {
            mockApi({ tasks: [task({ timebox: timebox() }), PINNED] });
            await renderSheet();

            await click('Remove timebox');

            expect(window.api.timebox.remove).toHaveBeenCalledWith('acme', 42);
            expect(screen.queryByRole('dialog')).toBeNull();
            expect(screen.getByRole('status')).toHaveTextContent('Timebox removed');
            expect(screen.getByTestId('timebox')).toHaveTextContent('null');
        });

        it('switches to set mode when the timebox was removed elsewhere', async () => {
            mockApi({
                tasks: [task({ timebox: timebox() }), PINNED],
                update: vi.fn().mockResolvedValue({ ok: false, error: { code: 'not_found' } })
            });
            await renderSheet();

            await click('Save timebox');

            expect(within(sheet()).getByRole('alert')).toHaveTextContent(
                'This timebox was removed.'
            );
            expect(within(sheet()).getByRole('heading', { name: 'Set timebox' })).toBeVisible();
        });

        it('switches between modes with the picked task', async () => {
            mockApi({ tasks: [task({ timebox: timebox() }), PINNED] });
            await renderSheet();

            await choose(/task/i, 'Sprint retro notes · Website');
            expect(within(sheet()).getByRole('heading', { name: 'Set timebox' })).toBeVisible();

            await choose(/task/i, 'Design system audit · Website');
            expect(within(sheet()).getByRole('heading', { name: 'Edit timebox' })).toBeVisible();
        });
    });
});
