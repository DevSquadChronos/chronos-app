import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '@/renderer/contexts/AuthProvider';
import { WithAuth } from './test-utils/providers';

let pushSignedOut;
let pushSessionInvalidated;
let pushSessionUpdated;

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
});
