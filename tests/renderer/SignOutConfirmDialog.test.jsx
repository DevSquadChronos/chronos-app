import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SignOutConfirmDialog from '@/renderer/components/auth/SignOutConfirmDialog';

function trackingSnapshot(overrides = {}) {
    return {
        sessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'atlas-labs',
        task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        durationMs: 0,
        runningSince: null,
        syncState: 'synced',
        dailyBaselineMs: 0,
        ...overrides
    };
}

function mockApi(tracking) {
    window.api = {
        auth: {
            signOut: vi.fn().mockResolvedValue({ ok: true })
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking }),
            pause: vi.fn().mockResolvedValue({
                ok: true,
                tracking: trackingSnapshot({ status: 'paused' })
            })
        }
    };
}

async function openDialog() {
    fireEvent.click(screen.getByRole('button', { name: /^sign out$/i }));

    return screen.findByRole('dialog');
}

describe('SignOutConfirmDialog', () => {
    beforeEach(() => mockApi(null));

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('signs out directly when nothing is being tracked', async () => {
        render(<SignOutConfirmDialog />);
        await openDialog();

        expect(screen.getByRole('heading', { name: 'Sign out?' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

        await waitFor(() => expect(window.api.auth.signOut).toHaveBeenCalledWith({ force: false }));
        expect(window.api.tracking.pause).not.toHaveBeenCalled();
    });

    it('pauses the running session before signing out', async () => {
        mockApi(trackingSnapshot());

        render(<SignOutConfirmDialog />);
        await openDialog();

        expect(
            screen.getByRole('heading', { name: /pause tracking and sign out\?/i })
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /pause tracking and sign out/i }));

        await waitFor(() => expect(window.api.auth.signOut).toHaveBeenCalledWith({ force: true }));
        expect(window.api.tracking.pause).toHaveBeenCalledTimes(1);
    });

    it('leaves an already paused session untouched', async () => {
        mockApi(trackingSnapshot({ status: 'paused' }));

        render(<SignOutConfirmDialog />);
        await openDialog();

        expect(screen.getByRole('heading', { name: 'Sign out?' })).toBeInTheDocument();
        expect(screen.getByText(/paused time entry is already saved/i)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

        await waitFor(() => expect(window.api.auth.signOut).toHaveBeenCalledWith({ force: true }));
        expect(window.api.tracking.pause).not.toHaveBeenCalled();
    });

    it('reports the outcome to the caller', async () => {
        const onSignedOut = vi.fn();

        render(<SignOutConfirmDialog onSignedOut={onSignedOut} />);
        await openDialog();

        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

        await waitFor(() => expect(onSignedOut).toHaveBeenCalledTimes(1));
    });

    it('blocks sign-out and warns when unsynced work remains', async () => {
        const onSignedOut = vi.fn();
        window.api.auth.signOut = vi
            .fn()
            .mockResolvedValue({ ok: false, error: { code: 'sync_pending', pendingCount: 3 } });

        render(<SignOutConfirmDialog onSignedOut={onSignedOut} />);
        await openDialog();

        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

        await waitFor(() =>
            expect(screen.getByRole('heading', { name: "Can't sign out yet" })).toBeInTheDocument()
        );
        expect(screen.getByText(/3 unsynced items couldn't be sent/i)).toBeInTheDocument();
        expect(onSignedOut).not.toHaveBeenCalled();
        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('blocks sign-out and warns when the app is offline', async () => {
        const onSignedOut = vi.fn();
        window.api.auth.signOut = vi
            .fn()
            .mockResolvedValue({ ok: false, error: { code: 'offline', pendingCount: 0 } });

        render(<SignOutConfirmDialog onSignedOut={onSignedOut} />);
        await openDialog();

        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

        await waitFor(() =>
            expect(screen.getByRole('heading', { name: "You're offline" })).toBeInTheDocument()
        );
        expect(
            screen.getByText(/reconnect to the internet before signing out/i)
        ).toBeInTheDocument();
        expect(onSignedOut).not.toHaveBeenCalled();
        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('lets the member retry sign-out after connectivity returns', async () => {
        const onSignedOut = vi.fn();
        window.api.auth.signOut = vi
            .fn()
            .mockResolvedValueOnce({ ok: false, error: { code: 'sync_pending', pendingCount: 1 } })
            .mockResolvedValueOnce({ ok: true });

        render(<SignOutConfirmDialog onSignedOut={onSignedOut} />);
        await openDialog();

        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
        await screen.findByRole('button', { name: 'Try again' });

        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

        await waitFor(() => expect(onSignedOut).toHaveBeenCalledTimes(1));
        expect(window.api.auth.signOut).toHaveBeenCalledTimes(2);
    });

    it('opens from a custom trigger and closes with Cancel without signing out', async () => {
        render(<SignOutConfirmDialog trigger={<span>Account menu</span>} />);

        fireEvent.click(screen.getByText('Account menu'));
        await screen.findByRole('dialog');

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(window.api.auth.signOut).not.toHaveBeenCalled();
    });

    it('closes on Escape when nothing is in flight', async () => {
        render(<SignOutConfirmDialog />);
        await openDialog();

        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(window.api.auth.signOut).not.toHaveBeenCalled();
    });

    it('keeps the dialog locked and ignores a second open while sign-out is in flight', async () => {
        const onSignedOut = vi.fn();
        let finishSignOut;
        window.api.auth.signOut = vi.fn(
            () =>
                new Promise((resolve) => {
                    finishSignOut = resolve;
                })
        );

        render(
            <SignOutConfirmDialog onSignedOut={onSignedOut} trigger={<span>Account menu</span>} />
        );

        fireEvent.click(screen.getByText('Account menu'));
        await screen.findByRole('dialog');
        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

        const signingOut = await screen.findByRole('button', { name: 'Signing out…' });
        expect(signingOut).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();

        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
        fireEvent.click(screen.getByText('Account menu'));

        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(window.api.tracking.getState).toHaveBeenCalledTimes(1);

        await act(async () => finishSignOut({ ok: true }));

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(onSignedOut).toHaveBeenCalledTimes(1);
    });

    it('treats a sign-out answer without a result as success', async () => {
        const onSignedOut = vi.fn();
        window.api.auth.signOut = vi.fn().mockResolvedValue(undefined);

        render(<SignOutConfirmDialog onSignedOut={onSignedOut} />);
        await openDialog();

        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

        await waitFor(() => expect(onSignedOut).toHaveBeenCalledTimes(1));
    });

    it('signs out without a bridge and with no tracking state to read', async () => {
        const onSignedOut = vi.fn();
        delete window.api;

        render(<SignOutConfirmDialog onSignedOut={onSignedOut} />);
        await openDialog();

        expect(screen.getByRole('heading', { name: 'Sign out?' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

        await waitFor(() => expect(onSignedOut).toHaveBeenCalledTimes(1));
    });

    it('explains that signing out pauses a running timer', async () => {
        mockApi(trackingSnapshot());

        render(<SignOutConfirmDialog />);
        await openDialog();

        expect(
            screen.getByText(/signing out pauses it first so the time tracked so far is saved/i)
        ).toBeInTheDocument();
    });

    it('uses the singular wording for one unsynced item', async () => {
        window.api.auth.signOut = vi
            .fn()
            .mockResolvedValue({ ok: false, error: { code: 'sync_pending', pendingCount: 1 } });

        render(<SignOutConfirmDialog />);
        await openDialog();

        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

        expect(await screen.findByText(/^1 unsynced item couldn't be sent/i)).toBeInTheDocument();
    });
});
