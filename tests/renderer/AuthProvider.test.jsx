import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '@/renderer/contexts/AuthProvider';
import { WithAuth } from './test-utils/providers';

let pushSignedOut;
let pushSessionInvalidated;
let pushSessionUpdated;
let captured = null;

function mockApi() {
    window.api = {
        auth: {
            getSession: vi.fn().mockResolvedValue({
                signedIn: true,
                email: 'member@example.com',
                name: 'Member',
                avatar: 'https://old.example/icon.webp',
                signInMethod: 'password'
            }),
            onSignedOut: vi.fn((callback) => {
                pushSignedOut = callback;

                return vi.fn();
            }),
            onSessionUpdated: vi.fn((callback) => {
                pushSessionUpdated = callback;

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

    captured = auth;

    return (
        <div>
            <span data-testid="status">{auth.status}</span>
            <span data-testid="email">{auth.email}</span>
            <span data-testid="avatar">{auth.avatar ?? 'none'}</span>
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
        pushSessionUpdated = undefined;
        captured = null;
        mockApi();
    });

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('clears an avatar removed in the web app when the profile refreshes', async () => {
        await renderSignedIn();
        expect(screen.getByTestId('avatar')).toHaveTextContent('https://old.example/icon.webp');

        act(() =>
            pushSessionUpdated({
                signedIn: true,
                email: 'member@example.com',
                name: 'Member',
                avatar: null,
                signInMethod: 'password'
            })
        );

        expect(screen.getByTestId('avatar')).toHaveTextContent('none');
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

    it('signs out from the app and drops the account details and notice', async () => {
        await renderSignedIn();
        act(() => pushSessionInvalidated({ reason: 'session_expired' }));
        expect(screen.getByTestId('notice')).toHaveTextContent('Your session has expired');

        act(() => captured.signOut());

        expect(screen.getByTestId('status')).toHaveTextContent('signed-out');
        expect(screen.getByTestId('email')).toHaveTextContent('');
        expect(screen.getByTestId('notice')).toHaveTextContent('');
    });

    it('signs in with a handed-over session and clears a pending expiry notice', async () => {
        window.api.auth.getSession.mockResolvedValue({
            signedIn: false,
            reason: 'session_expired'
        });
        render(
            <WithAuth>
                <Probe />
            </WithAuth>
        );
        await waitFor(() =>
            expect(screen.getByTestId('notice')).toHaveTextContent('Your session has expired')
        );

        act(() =>
            captured.handleSignedIn({
                signedIn: true,
                email: 'new@example.com',
                name: 'New Member',
                avatar: null,
                signInMethod: 'password'
            })
        );

        expect(screen.getByTestId('status')).toHaveTextContent('signed-in');
        expect(screen.getByTestId('email')).toHaveTextContent('new@example.com');
        expect(screen.getByTestId('notice')).toHaveTextContent('');
    });

    it('starts signed out without a notice when the session was not expired', async () => {
        window.api.auth.getSession.mockResolvedValue({ signedIn: false, reason: 'no_session' });

        render(
            <WithAuth>
                <Probe />
            </WithAuth>
        );

        await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'));
        expect(screen.getByTestId('notice')).toHaveTextContent('');
    });

    it('starts signed out when the session check returns nothing', async () => {
        window.api.auth.getSession.mockResolvedValue(undefined);

        render(
            <WithAuth>
                <Probe />
            </WithAuth>
        );

        await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'));
        expect(screen.getByTestId('notice')).toHaveTextContent('');
    });

    it('ignores a session check that finishes after a newer one was started', async () => {
        let resolveFirst;
        let resolveSecond;
        window.api.auth.getSession
            .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
            .mockImplementationOnce(() => new Promise((resolve) => (resolveSecond = resolve)));

        render(
            <StrictMode>
                <WithAuth>
                    <Probe />
                </WithAuth>
            </StrictMode>
        );

        await act(async () => resolveSecond({ signedIn: true, email: 'member@example.com' }));
        await act(async () => resolveFirst({ signedIn: false, reason: 'session_expired' }));

        expect(screen.getByTestId('status')).toHaveTextContent('signed-in');
        expect(screen.getByTestId('notice')).toHaveTextContent('');
    });

    it('stays loading and does not crash when the desktop bridge is missing', () => {
        delete window.api;

        render(
            <WithAuth>
                <Probe />
            </WithAuth>
        );

        expect(screen.getByTestId('status')).toHaveTextContent('loading');
    });

    it('works with a bridge that has no profile-update push', async () => {
        delete window.api.auth.onSessionUpdated;

        await renderSignedIn();

        expect(screen.getByTestId('email')).toHaveTextContent('member@example.com');
    });

    it('unsubscribes from the auth pushes when unmounted', async () => {
        const unsubscribers = [vi.fn(), vi.fn(), vi.fn()];
        window.api.auth.onSignedOut.mockReturnValueOnce(unsubscribers[0]);
        window.api.auth.onSessionUpdated.mockReturnValueOnce(unsubscribers[1]);
        window.api.auth.onSessionInvalidated.mockReturnValueOnce(unsubscribers[2]);

        await renderSignedIn();
        cleanup();

        unsubscribers.forEach((unsubscribe) => expect(unsubscribe).toHaveBeenCalledTimes(1));
    });
});
