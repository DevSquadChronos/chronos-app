import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import SidebarFooter from '@/renderer/components/sidebar/SidebarFooter';
import { useAuth } from '@/renderer/contexts/AuthProvider';
import { WithAuth, WithColorScheme } from './test-utils/providers';

const THEME_STORAGE_KEY = 'chronos-dark-mode';

function mockApi({ name = 'Jane Doe', email = 'jane.doe@example.com', avatar } = {}) {
    window.api = {
        auth: {
            getSession: vi.fn().mockResolvedValue({ signedIn: true, name, email, avatar }),
            onSessionInvalidated: vi.fn(() => () => {}),
            onSignedOut: vi.fn(() => () => {}),
            signOut: vi.fn().mockResolvedValue({ ok: true })
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            pause: vi.fn()
        }
    };
}

function AuthStatusProbe() {
    const { status } = useAuth();

    return <span data-testid="auth-status">{status}</span>;
}

async function renderFooter(props = {}) {
    const result = render(
        <WithAuth>
            <WithColorScheme>
                <AuthStatusProbe />
                <SidebarFooter {...props} />
            </WithColorScheme>
        </WithAuth>
    );

    await act(async () => {});

    return result;
}

async function openMenu() {
    fireEvent.keyDown(screen.getByRole('button', { name: /jane.doe@example.com/i }), {
        key: 'ArrowDown'
    });
    return screen.findByRole('menu');
}

describe('SidebarFooter', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.removeItem(THEME_STORAGE_KEY);
        document.documentElement.classList.remove('dark');
    });

    it('shows the member name and email', async () => {
        mockApi();
        await renderFooter();

        expect(screen.getByText('Jane Doe')).toBeInTheDocument();
        expect(screen.getByText('jane.doe@example.com')).toBeInTheDocument();
    });

    it('opens a menu with Settings and Log out, without the theme item (DTT-204)', async () => {
        mockApi();
        await renderFooter();
        await openMenu();

        expect(screen.getByRole('menuitem', { name: /settings/i })).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: /log out/i })).toBeInTheDocument();
        expect(screen.queryByRole('menuitem', { name: /switch to/i })).not.toBeInTheDocument();
    });

    it('toggles the theme from its own row above the account (DTT-204)', async () => {
        mockApi();
        await renderFooter();

        const toggle = screen.getByRole('button', { name: /switch to dark mode/i });

        expect(toggle).toHaveTextContent('Dark mode');

        fireEvent.click(toggle);

        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(screen.getByRole('button', { name: /switch to light mode/i })).toHaveTextContent(
            'Light mode'
        );
    });

    it('labels the toggle by the current theme', async () => {
        localStorage.setItem(THEME_STORAGE_KEY, 'dark');
        mockApi();
        await renderFooter();

        expect(screen.getByRole('button', { name: /switch to light mode/i })).toBeInTheDocument();
    });

    it('keeps an icon-only toggle in the collapsed rail (DTT-204)', async () => {
        mockApi();
        await renderFooter({ compact: true });

        const toggle = screen.getByRole('button', { name: /switch to dark mode/i });

        expect(toggle).not.toHaveTextContent('Dark mode');
    });

    it('opens the sign-out confirmation from the menu', async () => {
        mockApi();
        await renderFooter();
        await openMenu();

        fireEvent.click(screen.getByRole('menuitem', { name: /log out/i }));

        expect(await screen.findByRole('dialog')).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Sign out?' })).toBeInTheDocument();
    });

    it('marks the session signed out once sign-out is confirmed', async () => {
        mockApi();
        await renderFooter();

        fireEvent.keyDown(screen.getByRole('button', { name: /jane.doe@example.com/i }), {
            key: 'ArrowDown'
        });
        fireEvent.click(await screen.findByRole('menuitem', { name: /log out/i }));
        await screen.findByRole('dialog');

        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

        await waitFor(() => expect(window.api.auth.signOut).toHaveBeenCalledTimes(1));
        expect(screen.getByTestId('auth-status')).toHaveTextContent('signed-out');
    });
});
