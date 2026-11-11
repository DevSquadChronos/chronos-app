import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import UpdatesCard from '@/renderer/components/settings/UpdatesCard';

let statusCb;

function mockApi(initial) {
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

        expect(window.api.updates.quitAndInstall).toHaveBeenCalledTimes(1);
    });

    it('offers Download & install from the available state and triggers it on click', async () => {
        mockApi({ state: 'idle', version: null, percent: null, message: null });
        render(<UpdatesCard />);
        await act(async () => {});

        push({ state: 'available', version: '2.0.0', percent: null, message: null });

        const install = await screen.findByRole('button', { name: /download & install/i });
        fireEvent.click(install);

        expect(window.api.updates.quitAndInstall).toHaveBeenCalledTimes(1);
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
