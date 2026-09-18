import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '@/App';

describe('App', () => {
    beforeEach(() => {
        window.api = {
            getAppInfo: vi.fn().mockResolvedValue({
                name: 'Chronos',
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
            },
            organizations: {
                list: vi.fn().mockResolvedValue({ ok: true, organizations: [] })
            },
            tasks: {
                list: vi.fn().mockResolvedValue({ ok: true, tasks: [] })
            },
            tracking: {
                getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
                start: vi.fn(),
                pause: vi.fn(),
                resume: vi.fn(),
                onStateChanged: vi.fn().mockReturnValue(() => {})
            },
            idle: {
                getPrompt: vi.fn().mockResolvedValue({ ok: true, prompt: null }),
                working: vi.fn(),
                notWorking: vi.fn(),
                onPromptChanged: vi.fn().mockReturnValue(() => {})
            },
            permissions: {
                getScreenRecordingStatus: vi.fn().mockResolvedValue('granted'),
                openScreenRecordingSettings: vi.fn().mockResolvedValue(undefined)
            }
        };
    });

    afterEach(() => {
        cleanup();
        delete window.api;
        document.documentElement.classList.remove('dark');
    });

    it('shows the signed-in member email once the session resolves', async () => {
        render(<App />);

        expect(await screen.findByText('member@example.com')).toBeInTheDocument();
    });

    it('toggles dark mode when the button is clicked', async () => {
        render(<App />);

        const toggle = await screen.findByRole('button', { name: /switch to dark mode/i });
        fireEvent.click(toggle);

        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(screen.getByRole('button', { name: /switch to light mode/i })).toBeInTheDocument();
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
