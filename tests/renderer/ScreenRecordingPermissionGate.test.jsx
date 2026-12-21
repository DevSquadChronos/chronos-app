import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ScreenRecordingPermissionGate from '@/renderer/components/permissions/ScreenRecordingPermissionGate';

function mockApi(status) {
    window.api = {
        permissions: {
            getScreenRecordingStatus: vi.fn().mockResolvedValue(status),
            openScreenRecordingSettings: vi.fn().mockResolvedValue(undefined)
        }
    };
}

describe('ScreenRecordingPermissionGate', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
        vi.useRealTimers();
    });

    it('renders nothing when the permission is already granted', async () => {
        mockApi('granted');

        render(<ScreenRecordingPermissionGate />);

        await waitFor(() =>
            expect(window.api.permissions.getScreenRecordingStatus).toHaveBeenCalled()
        );
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('shows a blocking dialog when the permission is denied, with an action to open settings', async () => {
        mockApi('denied');

        render(<ScreenRecordingPermissionGate />);

        const dialog = await screen.findByRole('dialog');
        expect(dialog).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /close/i })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /open system settings/i }));

        expect(window.api.permissions.openScreenRecordingSettings).toHaveBeenCalledTimes(1);
    });

    it('closes automatically once polling detects the permission was granted', async () => {
        vi.useFakeTimers();
        mockApi('denied');

        render(<ScreenRecordingPermissionGate />);

        await act(async () => {
            await Promise.resolve();
        });
        expect(screen.getByRole('dialog')).toBeInTheDocument();

        window.api.permissions.getScreenRecordingStatus.mockResolvedValue('granted');

        await act(async () => {
            await vi.advanceTimersByTimeAsync(3000);
        });

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('stops checking for good once the permission is granted, trusting it stays that way', async () => {
        vi.useFakeTimers();
        mockApi('denied');

        render(<ScreenRecordingPermissionGate />);

        await act(async () => {
            await Promise.resolve();
        });
        expect(screen.getByRole('dialog')).toBeInTheDocument();

        window.api.permissions.getScreenRecordingStatus.mockResolvedValue('granted');

        await act(async () => {
            await vi.advanceTimersByTimeAsync(3000);
        });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        const callsAfterGranted = window.api.permissions.getScreenRecordingStatus.mock.calls.length;

        await act(async () => {
            await vi.advanceTimersByTimeAsync(30_000);
        });

        expect(window.api.permissions.getScreenRecordingStatus.mock.calls).toHaveLength(
            callsAfterGranted
        );
    });

    it('stops polling after unmount', async () => {
        vi.useFakeTimers();
        mockApi('denied');

        const { unmount } = render(<ScreenRecordingPermissionGate />);

        await act(async () => {
            await Promise.resolve();
        });

        unmount();

        const callsBefore = window.api.permissions.getScreenRecordingStatus.mock.calls.length;

        await act(async () => {
            await vi.advanceTimersByTimeAsync(9000);
        });

        expect(window.api.permissions.getScreenRecordingStatus.mock.calls).toHaveLength(
            callsBefore
        );
    });

    it('cancels Escape so the blocking dialog cannot be dismissed', async () => {
        mockApi('denied');

        render(<ScreenRecordingPermissionGate />);

        const dialog = await screen.findByRole('dialog');

        expect(fireEvent.keyDown(dialog, { key: 'Escape' })).toBe(false);
        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('stays closed without the bridge', async () => {
        render(<ScreenRecordingPermissionGate />);

        await act(async () => {});

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('ignores a status reply that arrives after unmount', async () => {
        let resolveStatus;
        window.api = {
            permissions: {
                getScreenRecordingStatus: vi.fn(
                    () =>
                        new Promise((resolve) => {
                            resolveStatus = resolve;
                        })
                ),
                openScreenRecordingSettings: vi.fn().mockResolvedValue(undefined)
            }
        };

        const { unmount } = render(<ScreenRecordingPermissionGate />);

        unmount();

        await act(async () => resolveStatus('denied'));

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('does not throw when the bridge disappears before the settings button is pressed', async () => {
        mockApi('denied');

        render(<ScreenRecordingPermissionGate />);

        const button = await screen.findByRole('button', { name: /open system settings/i });

        delete window.api;

        expect(() => fireEvent.click(button)).not.toThrow();
    });
});
