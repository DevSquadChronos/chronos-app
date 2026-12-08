import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import UnmonitoredFoldersNotice from '@/renderer/components/timer/UnmonitoredFoldersNotice';

let pushStatus;

function mockApi(unmonitoredFolders = []) {
    window.api = {
        gitRemotes: {
            getStatus: vi.fn().mockResolvedValue({ unmonitoredFolders }),
            onStatusChanged: vi.fn((callback) => {
                pushStatus = callback;

                return () => {};
            }),
            openPrivacySettings: vi.fn().mockResolvedValue(undefined)
        }
    };
}

async function renderNotice() {
    const result = render(<UnmonitoredFoldersNotice />);

    await act(async () => {});

    return result;
}

describe('UnmonitoredFoldersNotice', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('renders nothing when every folder is monitored', async () => {
        mockApi([]);
        const { container } = await renderNotice();

        expect(container).toBeEmptyDOMElement();
    });

    it('renders nothing without the bridge', async () => {
        const { container } = await renderNotice();

        expect(container).toBeEmptyDOMElement();
    });

    it('lists the unmonitored folders', async () => {
        mockApi(['documents', 'desktop']);
        await renderNotice();

        expect(screen.getByText("Some folders aren't monitored")).toBeInTheDocument();
        expect(screen.getByText(/in Documents and Desktop\./)).toBeInTheDocument();
    });

    it('follows pushed status changes', async () => {
        mockApi(['downloads']);
        await renderNotice();

        await act(async () => pushStatus({ unmonitoredFolders: [] }));

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('opens System Settings from the button', async () => {
        mockApi(['documents']);
        await renderNotice();

        fireEvent.click(screen.getByRole('button', { name: 'Open System Settings' }));

        expect(window.api.gitRemotes.openPrivacySettings).toHaveBeenCalledTimes(1);
    });

    it('names three folders in one sentence', async () => {
        mockApi(['documents', 'desktop', 'downloads']);
        await renderNotice();

        expect(screen.getByText(/in Documents, Desktop and Downloads\./)).toBeInTheDocument();
    });

    it('names a single folder without a conjunction', async () => {
        mockApi(['downloads']);
        await renderNotice();

        expect(screen.getByText(/in Downloads\./)).toBeInTheDocument();
    });

    it('stays hidden for folders it does not know', async () => {
        mockApi(['music']);
        const { container } = await renderNotice();

        expect(container).toBeEmptyDOMElement();
    });

    it('logs the failure when System Settings cannot be opened', async () => {
        mockApi(['documents']);
        const failure = new Error('settings unavailable');
        window.api.gitRemotes.openPrivacySettings = vi.fn().mockRejectedValue(failure);
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

        await renderNotice();

        fireEvent.click(screen.getByRole('button', { name: 'Open System Settings' }));

        await act(async () => {});

        expect(consoleError).toHaveBeenCalledWith(
            '[git-remotes] could not open System Settings',
            failure
        );

        consoleError.mockRestore();
    });
});
