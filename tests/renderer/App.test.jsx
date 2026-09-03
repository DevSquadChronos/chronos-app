import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '@/App';

describe('App', () => {
    beforeEach(() => {
        window.api = {
            getAppInfo: vi.fn().mockResolvedValue({
                name: 'DevSquad Time Tracker',
                version: '0.1.0',
                platform: 'darwin'
            }),
            auth: {
                getSession: vi.fn().mockResolvedValue({
                    signedIn: true,
                    email: 'member@example.com',
                    signInMethod: 'password'
                }),
                onSessionInvalidated: vi.fn().mockReturnValue(() => {}),
                signOut: vi.fn().mockResolvedValue({ ok: true })
            }
        };
    });

    afterEach(() => {
        cleanup();
        delete window.api;
        document.documentElement.classList.remove('dark');
    });

    it('shows the app version once signed in and window.api resolves', async () => {
        render(<App />);

        expect(await screen.findByText('v0.1.0 — darwin')).toBeInTheDocument();
    });

    it('toggles dark mode when the button is clicked', async () => {
        render(<App />);

        const toggle = await screen.findByRole('button', { name: /dark mode/i });
        fireEvent.click(toggle);

        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(screen.getByRole('button', { name: /light mode/i })).toBeInTheDocument();
    });

    it('shows the sign-in screen when no session is stored', async () => {
        window.api.auth.getSession = vi.fn().mockResolvedValue({
            signedIn: false,
            reason: null
        });

        render(<App />);

        expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    });
});
