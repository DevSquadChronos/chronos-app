import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/renderer/App';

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
                    name: 'Member Example',
                    signInMethod: 'password'
                }),
                onSessionInvalidated: vi.fn().mockReturnValue(() => {}),
                onSignedOut: vi.fn().mockReturnValue(() => {}),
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
        localStorage.clear();
    });

    it('shows the signed-in member email once the session resolves', async () => {
        render(<App />);

        expect((await screen.findAllByText('member@example.com')).length).toBeGreaterThan(0);
    });

    it('switches to dark from the sidebar Theme row (DTT-242)', async () => {
        render(<App />);

        fireEvent.click(await screen.findByRole('radio', { name: 'Dark' }));

        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
    });

    it('persists the theme choice across remounts', async () => {
        const { unmount } = render(<App />);

        fireEvent.click(await screen.findByRole('radio', { name: 'Dark' }));
        unmount();

        render(<App />);

        expect(await screen.findByRole('radio', { name: 'Dark' })).toHaveAttribute(
            'aria-checked',
            'true'
        );
        expect(document.documentElement.classList.contains('dark')).toBe(true);
    });

    it('defaults to light when nothing is stored, even when the OS prefers dark (DTT-242)', async () => {
        const matchMediaMock = vi.fn().mockReturnValue({
            matches: true,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn()
        });
        vi.stubGlobal('matchMedia', matchMediaMock);

        render(<App />);

        expect(await screen.findByRole('radio', { name: 'Light' })).toHaveAttribute(
            'aria-checked',
            'true'
        );
        expect(document.documentElement.classList.contains('dark')).toBe(false);

        vi.unstubAllGlobals();
    });

    it('shows the sign-in screen when no session is stored', async () => {
        window.api.auth.getSession = vi.fn().mockResolvedValue({
            signedIn: false,
            reason: null
        });

        render(<App />);

        expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
    });
});
