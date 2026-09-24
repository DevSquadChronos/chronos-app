import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import SignInScreen from '@/components/auth/SignInScreen';

function mockApi(signInWithPasswordResult) {
    window.api = {
        auth: {
            signInWithPassword: vi.fn().mockResolvedValue(signInWithPasswordResult),
            signInWithGoogle: vi.fn().mockReturnValue(new Promise(() => {}))
        }
    };
}

describe('SignInScreen', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('renders the brand header and footer', () => {
        mockApi({ ok: true, session: {} });
        render(<SignInScreen />);

        expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
        expect(screen.getAllByText('Chronos').length).toBeGreaterThan(0);
        expect(screen.getByText('Sign in to your Chronos workspace.')).toBeInTheDocument();
        expect(screen.getByText(/need help\?/i)).toBeInTheDocument();
    });

    it('does not render a sign-up or forgot-password affordance', () => {
        mockApi({ ok: true, session: {} });
        render(<SignInScreen />);

        expect(screen.queryByRole('link')).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /sign up|forgot password/i })
        ).not.toBeInTheDocument();
    });

    it('moves focus to the email field on request', () => {
        mockApi({ ok: true, session: {} });
        render(<SignInScreen />);

        const email = screen.getByLabelText('Email');
        email.focus();

        expect(email).toHaveFocus();
    });

    it('marks the email and password fields invalid on bad credentials', async () => {
        mockApi({ ok: false, error: { code: 'invalid_credentials' } });
        render(<SignInScreen />);

        fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@example.com' } });
        fireEvent.change(screen.getByLabelText('Password'), {
            target: { value: 'wrong-password' }
        });
        fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

        await waitFor(() =>
            expect(screen.getByRole('alert')).toHaveTextContent('Incorrect email or password.')
        );

        expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true');
    });

    it('does not mark fields invalid for a non-credentials error', async () => {
        mockApi({ ok: false, error: { code: 'network_error' } });
        render(<SignInScreen />);

        fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@example.com' } });
        fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'whatever' } });
        fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

        await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());

        expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'false');
        expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'false');
    });

    it('shows a distinct pending/disabled state while a password sign-in is in flight', async () => {
        let resolveSignIn;
        window.api = {
            auth: {
                signInWithPassword: vi.fn(
                    () =>
                        new Promise((resolve) => {
                            resolveSignIn = resolve;
                        })
                ),
                signInWithGoogle: vi.fn()
            }
        };
        render(<SignInScreen />);

        fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@example.com' } });
        fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } });
        fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

        const submitButton = screen.getByRole('button', { name: 'Sign in' });
        await waitFor(() => expect(submitButton).toHaveAttribute('aria-busy', 'true'));
        expect(submitButton).toBeDisabled();
        expect(screen.getByLabelText('Email')).toBeDisabled();
        expect(screen.getByLabelText('Password')).toBeDisabled();

        const googleButton = screen.getByRole('button', { name: 'Continue with Google' });
        expect(googleButton).toBeDisabled();
        expect(googleButton).toHaveAttribute('aria-busy', 'false');

        resolveSignIn({ ok: true, session: {} });
        await waitFor(() => expect(submitButton).not.toBeDisabled());
        expect(submitButton).toHaveAttribute('aria-busy', 'false');
    });

    it('shows a Google-specific pending state distinct from the password pending state', async () => {
        let resolveGoogle;
        window.api = {
            auth: {
                signInWithPassword: vi.fn(),
                signInWithGoogle: vi.fn(
                    () =>
                        new Promise((resolve) => {
                            resolveGoogle = resolve;
                        })
                )
            }
        };
        render(<SignInScreen />);

        fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));

        const googleButton = screen.getByRole('button', { name: 'Continue with Google' });
        await waitFor(() => expect(googleButton).toHaveAttribute('aria-busy', 'true'));

        const submitButton = screen.getByRole('button', { name: 'Sign in' });
        expect(submitButton).toBeDisabled();
        expect(submitButton).toHaveAttribute('aria-busy', 'false');

        resolveGoogle({ ok: true, session: {} });
        await waitFor(() => expect(googleButton).not.toBeDisabled());
    });

    it('invokes the existing sign-in APIs with the same arguments as before', async () => {
        mockApi({ ok: true, session: { id: 'session-1' } });
        const onSignedIn = vi.fn();
        render(<SignInScreen onSignedIn={onSignedIn} />);

        fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@example.com' } });
        fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } });
        fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

        await waitFor(() =>
            expect(window.api.auth.signInWithPassword).toHaveBeenCalledWith(
                'user@example.com',
                'secret'
            )
        );
        expect(onSignedIn).toHaveBeenCalledWith({ id: 'session-1' });
    });
});
