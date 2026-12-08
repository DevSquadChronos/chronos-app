import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SignIn from '@/renderer/components/auth/SignIn';
import { WithColorScheme } from './test-utils/providers';

function deferred() {
    let resolve;
    const promise = new Promise((r) => {
        resolve = r;
    });

    return { promise, resolve };
}

function mockApi(...attempts) {
    const signIn = vi.fn();

    for (const attempt of attempts) {
        signIn.mockImplementationOnce(() => {
            if (attempt.reject) {
                return Promise.reject(attempt.reject);
            }

            return attempt.promise ?? Promise.resolve(attempt);
        });
    }

    window.api = { auth: { signIn, cancelSignIn: vi.fn().mockResolvedValue(undefined) } };

    return window.api.auth;
}

function renderSignIn(props) {
    return render(
        <WithColorScheme>
            <SignIn {...props} />
        </WithColorScheme>
    );
}

function clickSignIn() {
    fireEvent.click(screen.getByRole('button', { name: /sign in with chronos/i }));
}

describe('SignIn (DTT-201)', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('renders the brand panel and the sign-in panel', () => {
        mockApi();
        renderSignIn();

        expect(screen.getByRole('img', { name: 'Chronos' })).toBeInTheDocument();
        expect(
            screen.getByRole('heading', { name: 'Every hour, accounted for.' })
        ).toBeInTheDocument();
        expect(screen.getByText('Built for teams like DevSquad')).toBeInTheDocument();
        expect(screen.getByText('Sign in')).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    });

    it('offers only Sign in with Chronos: no credential fields, no Google button', () => {
        mockApi();
        renderSignIn();

        expect(screen.getByRole('button', { name: /sign in with chronos/i })).toBeInTheDocument();
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(screen.queryByLabelText(/email|password/i)).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /google/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });

    it('shows the session-expired notice it is given', () => {
        mockApi();
        renderSignIn({ initialMessage: 'Your session has expired. Please sign in again.' });

        expect(screen.getByRole('alert')).toHaveTextContent('Your session has expired.');
    });

    it('waits for the browser with Reopen browser and Cancel while the attempt is pending', async () => {
        const auth = mockApi(deferred());
        renderSignIn();

        clickSignIn();

        expect(auth.signIn).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('status')).toHaveTextContent('Finish signing in from your browser');
        expect(screen.getByRole('button', { name: /reopen browser/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /sign in with chronos/i })
        ).not.toBeInTheDocument();
    });

    it('hands the session to onSignedIn on success', async () => {
        mockApi({ ok: true, session: { email: 'member@example.com' } });
        const onSignedIn = vi.fn();
        renderSignIn({ onSignedIn });

        clickSignIn();

        await waitFor(() =>
            expect(onSignedIn).toHaveBeenCalledWith({ email: 'member@example.com' })
        );
    });

    it('returns to the sign-in screen without a message on Cancel and drops the stale result', async () => {
        const pending = deferred();
        const auth = mockApi(pending);
        renderSignIn();

        clickSignIn();
        fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

        expect(auth.cancelSignIn).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('button', { name: /sign in with chronos/i })).toBeInTheDocument();

        await act(async () => pending.resolve({ ok: false, error: { code: 'sign_in_cancelled' } }));

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('starts a fresh attempt on Reopen browser and ignores the superseded one', async () => {
        const first = deferred();
        const second = deferred();
        const auth = mockApi(first, second);
        const onSignedIn = vi.fn();
        renderSignIn({ onSignedIn });

        clickSignIn();
        fireEvent.click(screen.getByRole('button', { name: /reopen browser/i }));
        expect(auth.signIn).toHaveBeenCalledTimes(2);

        await act(async () => first.resolve({ ok: false, error: { code: 'sign_in_cancelled' } }));
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.getByRole('status')).toBeInTheDocument();

        await act(async () => second.resolve({ ok: true, session: { email: 'b@example.com' } }));
        expect(onSignedIn).toHaveBeenCalledWith({ email: 'b@example.com' });
    });

    it.each([
        ['sign_in_cancelled', 'Sign-in was not completed. Please try again.'],
        ['sign_in_failed', 'Sign-in failed, please try again.'],
        ['network_error', "Can't reach the server. Check your connection and try again."],
        ['unknown_error', 'Something went wrong. Please try again.']
    ])('shows the %s message and returns to the sign-in screen', async (code, message) => {
        mockApi({ ok: false, error: { code } });
        renderSignIn();

        clickSignIn();

        await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(message));
        expect(screen.getByRole('button', { name: /sign in with chronos/i })).toBeInTheDocument();
    });

    it('shows the generic message when the bridge call throws', async () => {
        mockApi({ reject: new Error('bridge down') });
        renderSignIn();

        clickSignIn();

        await waitFor(() =>
            expect(screen.getByRole('alert')).toHaveTextContent(
                'Something went wrong. Please try again.'
            )
        );
    });

    it('clears an earlier message when a new attempt starts', async () => {
        mockApi({ ok: false, error: { code: 'sign_in_failed' } }, deferred());
        renderSignIn();

        clickSignIn();
        await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
        clickSignIn();

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    describe('theme switch (DTT-203)', () => {
        afterEach(() => {
            localStorage.removeItem('chronos-dark-mode');
            document.documentElement.classList.remove('dark');
        });

        it('switches to dark and stores the shared theme preference', () => {
            mockApi();
            renderSignIn();

            const group = screen.getByRole('radiogroup', { name: 'Theme' });
            expect(within(group).getAllByRole('radio')).toHaveLength(3);

            fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));

            expect(document.documentElement.classList.contains('dark')).toBe(true);
            expect(localStorage.getItem('chronos-dark-mode')).toBe('dark');
            expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute(
                'aria-checked',
                'true'
            );
        });

        it('starts in the stored dark theme', () => {
            localStorage.setItem('chronos-dark-mode', 'dark');
            mockApi();
            renderSignIn();

            expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute(
                'aria-checked',
                'true'
            );
        });

        it('offers System and starts on it when it is stored (DTT-242)', () => {
            localStorage.setItem('chronos-dark-mode', 'system');
            mockApi();
            renderSignIn();

            expect(screen.getByRole('radio', { name: /^System/ })).toHaveAttribute(
                'aria-checked',
                'true'
            );
        });

        it('keeps the waiting state when the theme changes', () => {
            mockApi(deferred());
            renderSignIn();

            clickSignIn();
            fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));

            expect(screen.getByRole('status')).toHaveTextContent(
                'Finish signing in from your browser'
            );
        });
    });
});
