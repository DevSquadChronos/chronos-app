import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import UpdatesCard from '@/renderer/components/settings/UpdatesCard';

let statusCb;

const PAUSED_NONE = { ok: true, tracking: null };
const RUNNING = { ok: true, tracking: { status: 'running' } };

function mockApi(initial, trackingState = PAUSED_NONE) {
    statusCb = null;
    const unsubscribe = vi.fn();

    window.api = {
        updates: {
            getStatus: vi.fn().mockResolvedValue(initial),
            check: vi.fn().mockResolvedValue(initial),
            quitAndInstall: vi.fn().mockResolvedValue(undefined),
            onStatusChanged: vi.fn((cb) => {
                statusCb = cb;

                return unsubscribe;
            })
        },
        tracking: {
            getState: vi.fn().mockResolvedValue(trackingState),
            pause: vi.fn().mockResolvedValue({ ok: true })
        }
    };

    return unsubscribe;
}

function push(status) {
    act(() => {
        statusCb?.(status);
    });
}

afterEach(() => {
    cleanup();
    delete window.api;
});

describe('UpdatesCard', () => {
    it('seeds from getStatus and shows up-to-date', async () => {
        mockApi({ state: 'up-to-date', version: null, percent: null, message: null });
        render(<UpdatesCard />);

        await waitFor(() => expect(screen.getByText(/latest version/i)).toBeInTheDocument());
    });

    it('disables the check button and shows Checking while checking', async () => {
        mockApi({ state: 'idle', version: null, percent: null, message: null });
        render(<UpdatesCard />);
        await act(async () => {});

        push({ state: 'checking', version: null, percent: null, message: null });

        const button = await screen.findByRole('button', { name: /checking/i });
        expect(button).toBeDisabled();
    });

    it('shows Restart to update only once downloaded and installs on click', async () => {
        mockApi({ state: 'idle', version: null, percent: null, message: null });
        render(<UpdatesCard />);
        await act(async () => {});

        expect(screen.queryByRole('button', { name: /restart to update/i })).toBeNull();

        push({ state: 'downloaded', version: '2.0.0', percent: 100, message: null });

        const restart = await screen.findByRole('button', { name: /restart to update/i });
        fireEvent.click(restart);

        await waitFor(() => expect(window.api.updates.quitAndInstall).toHaveBeenCalledTimes(1));
    });

    it('offers Download & install from the available state and triggers it on click', async () => {
        mockApi({ state: 'idle', version: null, percent: null, message: null });
        render(<UpdatesCard />);
        await act(async () => {});

        push({ state: 'available', version: '2.0.0', percent: null, message: null });

        const install = await screen.findByRole('button', { name: /download & install/i });
        fireEvent.click(install);

        await waitFor(() => expect(window.api.updates.quitAndInstall).toHaveBeenCalledTimes(1));
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('asks before installing while the timer runs, then pauses it and installs', async () => {
        mockApi({ state: 'available', version: '2.0.0', percent: null, message: null }, RUNNING);
        render(<UpdatesCard />);

        fireEvent.click(await screen.findByRole('button', { name: /download & install/i }));

        const dialog = await screen.findByRole('dialog');

        expect(dialog).toHaveTextContent(/timer is running/i);
        expect(window.api.updates.quitAndInstall).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: /pause tracking and update/i }));

        await waitFor(() => expect(window.api.updates.quitAndInstall).toHaveBeenCalledTimes(1));
        expect(window.api.tracking.pause).toHaveBeenCalledTimes(1);
        expect(window.api.tracking.pause.mock.invocationCallOrder[0]).toBeLessThan(
            window.api.updates.quitAndInstall.mock.invocationCallOrder[0]
        );
    });

    it('installs nothing when the member cancels the running-timer prompt', async () => {
        mockApi({ state: 'available', version: '2.0.0', percent: null, message: null }, RUNNING);
        render(<UpdatesCard />);

        fireEvent.click(await screen.findByRole('button', { name: /download & install/i }));
        await screen.findByRole('dialog');
        fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(window.api.tracking.pause).not.toHaveBeenCalled();
        expect(window.api.updates.quitAndInstall).not.toHaveBeenCalled();
    });

    it('says Installing once the download is complete and the swap is underway', async () => {
        mockApi({ state: 'idle', version: null, percent: null, message: null });
        render(<UpdatesCard />);
        await act(async () => {});

        push({ state: 'downloading', version: '2.0.0', percent: 40, message: null });
        expect(screen.getByText('Downloading update…')).toBeInTheDocument();

        push({ state: 'downloading', version: '2.0.0', percent: 100, message: null });
        expect(screen.getByText('Installing update…')).toBeInTheDocument();
    });

    it('surfaces a sanitized error message', async () => {
        mockApi({
            state: 'error',
            version: null,
            percent: null,
            message: 'Could not check for updates.'
        });
        render(<UpdatesCard />);

        await waitFor(() =>
            expect(screen.getByText('Could not check for updates.')).toBeInTheDocument()
        );
    });

    it('unsubscribes on unmount', async () => {
        const unsubscribe = mockApi({ state: 'idle', version: null, percent: null, message: null });
        const { unmount } = render(<UpdatesCard />);

        await waitFor(() => expect(window.api.updates.onStatusChanged).toHaveBeenCalled());
        unmount();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
});
