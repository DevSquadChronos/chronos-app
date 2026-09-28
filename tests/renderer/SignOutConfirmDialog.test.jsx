import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import SignOutConfirmDialog from '@/renderer/components/auth/SignOutConfirmDialog';

function trackingSnapshot(overrides = {}) {
    return {
        sessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'atlas-labs',
        task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        accumulatedMs: 0,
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
});
