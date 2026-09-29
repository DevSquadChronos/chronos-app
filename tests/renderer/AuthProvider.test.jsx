import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { useAuth } from '@/renderer/contexts/AuthProvider';
import { WithAuth } from './test-utils/providers';

let pushSignedOut;
let pushSessionInvalidated;

function mockApi() {
    window.api = {
        auth: {
            getSession: vi.fn().mockResolvedValue({
                signedIn: true,
                email: 'member@example.com',
                name: 'Member',
                avatar: null,
                signInMethod: 'password'
            }),
            onSignedOut: vi.fn((callback) => {
                pushSignedOut = callback;
                return vi.fn();
            }),
            onSessionInvalidated: vi.fn((callback) => {
                pushSessionInvalidated = callback;
                return vi.fn();
            })
        }
    };
}

function Probe() {
    const auth = useAuth();

    return (
        <div>
            <span data-testid="status">{auth.status}</span>
            <span data-testid="email">{auth.email}</span>
            <span data-testid="notice">{auth.signInNotice ?? ''}</span>
        </div>
    );
}

async function renderSignedIn() {
    render(
        <WithAuth>
            <Probe />
        </WithAuth>
    );

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-in'));
}

describe('AuthProvider', () => {
    beforeEach(() => {
        pushSignedOut = undefined;
        pushSessionInvalidated = undefined;
        mockApi();
    });

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('returns to the signed-out state when the tray signs out', async () => {
        await renderSignedIn();

        act(() => pushSignedOut());

        expect(screen.getByTestId('status')).toHaveTextContent('signed-out');
        expect(screen.getByTestId('email')).toHaveTextContent('');
    });

    it('shows no expiry notice for a sign-out the member asked for', async () => {
        await renderSignedIn();

        act(() => pushSignedOut());

        expect(screen.getByTestId('notice')).toHaveTextContent('');
    });

    it('still explains an expired session', async () => {
        await renderSignedIn();

        act(() => pushSessionInvalidated({ reason: 'session_expired' }));

        expect(screen.getByTestId('status')).toHaveTextContent('signed-out');
        expect(screen.getByTestId('notice')).toHaveTextContent('Your session has expired');
    });
});
