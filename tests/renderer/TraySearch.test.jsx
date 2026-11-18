import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TrayApp from '@/renderer/components/tray/TrayApp';
import TraySearch from '@/renderer/components/tray/TraySearch';
import { TASKS, mockTrayApi, runningState, stoppedState } from './test-utils/tray';

function renderSearch() {
    const onPick = vi.fn();
    const onBack = vi.fn();

    render(<TraySearch tasks={TASKS} onPick={onPick} onBack={onBack} />);

    return { onPick, onBack, input: screen.getByRole('combobox') };
}

const type = (input, value) => fireEvent.change(input, { target: { value } });
const results = () => screen.queryAllByRole('option').map((option) => option.textContent);

describe('TraySearch (DTT-181)', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('focuses the search field on open and lists every task with its project', () => {
        const { input } = renderSearch();

        expect(input).toHaveFocus();
        expect(input).toHaveAttribute('placeholder', 'Search projects & tasks…');
        expect(results()).toEqual([
            'Retry queueMobile App',
            'Offline syncMobile App',
            'Push tokensWeb Console',
            'Crash logsMobile App',
            'Offline syncWeb Console'
        ]);
    });

    it('filters by task name, case-insensitive substring', () => {
        const { input } = renderSearch();

        type(input, 'SYNC');

        expect(results()).toEqual(['Offline syncMobile App', 'Offline syncWeb Console']);

        type(input, 'osy');

        expect(results()).toEqual([]);
    });

    it('filters by project name', () => {
        const { input } = renderSearch();

        type(input, 'web con');

        expect(results()).toEqual(['Push tokensWeb Console', 'Offline syncWeb Console']);
    });

    it('shows an empty state when nothing matches', () => {
        const { input } = renderSearch();

        type(input, 'zzz');

        expect(screen.getByText('No matching tasks')).toBeInTheDocument();
    });

    it('picks a result by click', () => {
        const { input, onPick } = renderSearch();

        type(input, 'push');
        fireEvent.click(screen.getByRole('option', { name: /Push tokens/ }));

        expect(onPick).toHaveBeenCalledWith(TASKS[2]);
    });

    it('picks a result with the arrows and Return', () => {
        const { input, onPick } = renderSearch();

        type(input, 'sync');
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        fireEvent.keyDown(input, { key: 'Enter' });

        expect(onPick).toHaveBeenCalledWith(TASKS[4]);
    });

    it('goes back on Escape', () => {
        const { input, onBack } = renderSearch();

        fireEvent.keyDown(input, { key: 'Escape' });

        expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('goes back from the Back button', () => {
        const { onBack, onPick } = renderSearch();

        fireEvent.click(screen.getByRole('button', { name: 'Back' }));

        expect(onBack).toHaveBeenCalledTimes(1);
        expect(onPick).not.toHaveBeenCalled();
    });

    describe('inside the popup', () => {
        async function openSearch(state) {
            const mocked = mockTrayApi(state);

            render(<TrayApp />);
            fireEvent.click(await screen.findByRole('menuitem', { name: /Search projects/ }));

            return { ...mocked, input: await screen.findByRole('combobox') };
        }

        it('switches to the picked task and returns to the menu', async () => {
            const { api, input } = await openSearch(runningState());

            type(input, 'crash');
            fireEvent.keyDown(input, { key: 'Enter' });

            await waitFor(() =>
                expect(api.tracking.switchTask).toHaveBeenCalledWith({
                    organizationSlug: 'atlas',
                    taskId: 4,
                    taskTitle: 'Crash logs',
                    projectName: 'Mobile App'
                })
            );
            expect(await screen.findByRole('menu')).toBeInTheDocument();
            expect(api.tray.dismiss).not.toHaveBeenCalled();
        });

        it('starts the picked task while stopped', async () => {
            const { api, input } = await openSearch(stoppedState());

            type(input, 'push');
            fireEvent.click(within(screen.getByRole('listbox')).getByRole('option'));

            await waitFor(() => expect(api.tracking.start).toHaveBeenCalledTimes(1));
        });

        it('returns to the menu from the Back button', async () => {
            const { api } = await openSearch(runningState());

            fireEvent.click(screen.getByRole('button', { name: 'Back' }));

            expect(await screen.findByRole('menu')).toBeInTheDocument();
            expect(api.tray.dismiss).not.toHaveBeenCalled();
        });

        it('returns to the menu on Escape without closing the popup', async () => {
            const { api, input } = await openSearch(runningState());

            fireEvent.keyDown(input, { key: 'Escape' });

            expect(await screen.findByRole('menu')).toBeInTheDocument();
            expect(api.tray.dismiss).not.toHaveBeenCalled();

            fireEvent.keyDown(document, { key: 'Escape' });

            expect(api.tray.dismiss).toHaveBeenCalledTimes(1);
        });
    });
});
