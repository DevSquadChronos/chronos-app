import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import TrayApp from '@/renderer/components/tray/TrayApp';
import { makeState, mockTrayApi, runningState, stoppedState } from './test-utils/tray';

async function renderTray(state = makeState()) {
    const { api } = mockTrayApi(state);

    render(<TrayApp />);
    await screen.findByRole('menu');

    return api;
}

const press = (key, options = { metaKey: true }, target = document) =>
    fireEvent.keyDown(target, { key, ...options });

describe('TrayApp shortcuts (DTT-181)', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it.each([
        ['running', runningState(), 'pause'],
        ['paused', makeState(), 'resume'],
        ['stopped', stoppedState(), 'start']
    ])('⌘P runs the first timer action while %s', async (_status, state, method) => {
        const api = await renderTray(state);

        press('p');

        await waitFor(() => expect(api.tracking[method]).toHaveBeenCalledTimes(1));
    });

    it('⌘. stops a running timer', async () => {
        const api = await renderTray(runningState());

        press('.');

        await waitFor(() => expect(api.tracking.stop).toHaveBeenCalledTimes(1));
    });

    it('⌘. does nothing unless the timer runs', async () => {
        const api = await renderTray(makeState());

        press('.');
        await Promise.resolve();

        expect(api.tracking.stop).not.toHaveBeenCalled();
    });

    it('⌘F opens the search', async () => {
        await renderTray();

        press('f');

        expect(await screen.findByRole('combobox')).toHaveFocus();
    });

    it('⌘E opens Edit time', async () => {
        const api = await renderTray();

        press('e');

        await waitFor(() => expect(api.webApp.openTimeEdit).toHaveBeenCalledTimes(1));
    });

    it.each(['o', ','])('⌘%s opens the main window', async (key) => {
        const api = await renderTray();

        press(key);

        await waitFor(() => expect(api.tray.openWindow).toHaveBeenCalledTimes(1));
    });

    it('⌘Q quits', async () => {
        const api = await renderTray();

        press('q');

        await waitFor(() => expect(api.tray.quit).toHaveBeenCalledTimes(1));
    });

    it('ignores the letters without ⌘ and events already handled', async () => {
        const api = await renderTray(runningState());

        press('p', {});
        press('q', {});
        const handled = new KeyboardEvent('keydown', { key: 'q', metaKey: true, bubbles: true });
        handled.preventDefault = () => {};
        Object.defineProperty(handled, 'defaultPrevented', { value: true });
        document.dispatchEvent(handled);
        await Promise.resolve();

        expect(api.tracking.pause).not.toHaveBeenCalled();
        expect(api.tray.quit).not.toHaveBeenCalled();
    });

    it('lets letters typed in the search reach the field', async () => {
        const api = await renderTray(runningState());
        press('f');
        const input = await screen.findByRole('combobox');

        press('p', {}, input);
        fireEvent.change(input, { target: { value: 'p' } });

        expect(input).toHaveValue('p');
        expect(api.tracking.pause).not.toHaveBeenCalled();
    });

    it('still runs ⌘ shortcuts from the search field', async () => {
        const api = await renderTray(runningState());
        press('f');
        const input = await screen.findByRole('combobox');

        press('.', { metaKey: true }, input);

        await waitFor(() => expect(api.tracking.stop).toHaveBeenCalledTimes(1));
    });

    it('closes the popup on Escape from the menu', async () => {
        const api = await renderTray();

        press('Escape', {});

        expect(api.tray.dismiss).toHaveBeenCalledTimes(1);
    });
});
