import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SidebarFooter from '@/renderer/components/sidebar/SidebarFooter';
import { useAuth } from '@/renderer/contexts/AuthProvider';
import { WithAuth, WithColorScheme, WithOrganizations } from './test-utils/providers';

const THEME_STORAGE_KEY = 'chronos-dark-mode';

function mockApi({ name = 'Jane Doe', email = 'jane.doe@example.com', avatar } = {}) {
    window.api = {
        getAppInfo: vi.fn().mockResolvedValue({ name: 'Chronos', version: '1.0.0' }),
        updates: {
            getStatus: vi.fn().mockResolvedValue({ state: 'idle' }),
            check: vi.fn(),
            quitAndInstall: vi.fn(),
            onStatusChanged: vi.fn(() => () => {})
        },
        auth: {
            getSession: vi.fn().mockResolvedValue({ signedIn: true, name, email, avatar }),
            onSessionInvalidated: vi.fn(() => () => {}),
            onSignedOut: vi.fn(() => () => {}),
            signOut: vi.fn().mockResolvedValue({ ok: true })
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            pause: vi.fn()
        },
        organizations: {
            list: vi.fn().mockResolvedValue({
                ok: true,
                organizations: [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }]
            }),
            setActive: vi.fn().mockResolvedValue({ ok: true })
        },
        timezone: {
            getState: vi.fn().mockResolvedValue({
                ok: true,
                state: {
                    custom: null,
                    organization: 'America/New_York',
                    effective: 'America/New_York'
                }
            }),
            set: vi.fn()
        },
        trackReminder: {
            getSettings: vi.fn().mockResolvedValue({ ok: true, settings: { enabled: true } }),
            setEnabled: vi.fn(),
            onSettingsChanged: vi.fn(() => () => {})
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
                <WithOrganizations>
                    <AuthStatusProbe />
                    <SidebarFooter {...props} />
                </WithOrganizations>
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

    it('opens a menu with Settings and Log out, without the theme item (DTT-257)', async () => {
        mockApi();
        await renderFooter();
        await openMenu();

        const items = screen.getAllByRole('menuitem');

        expect(items).toHaveLength(2);
        expect(items[0]).toHaveAccessibleName(/settings/i);
        expect(items[1]).toHaveAccessibleName(/log out/i);
        expect(screen.queryByRole('menuitem', { name: /switch to/i })).not.toBeInTheDocument();
    });

    it('opens the timezone selector from the Settings dialog (DTT-292)', async () => {
        mockApi();
        await renderFooter();
        await openMenu();

        await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: /settings/i })));
        await act(async () => {});

        expect(screen.getByRole('heading', { name: 'Timezone', level: 3 })).toBeInTheDocument();
        expect(screen.getByText(/New York, America/)).toBeInTheDocument();

        await act(async () => fireEvent.click(screen.getByRole('combobox', { name: 'Timezone' })));
        await act(async () => {});

        expect(screen.getByPlaceholderText(/search by city or time zone/i)).toBeInTheDocument();
        expect(window.api.timezone.getState).toHaveBeenCalledWith('acme');
    });

    it('shows a Theme row above the account with Light, Dark and System (DTT-242)', async () => {
        mockApi();
        await renderFooter();

        const group = screen.getByRole('radiogroup', { name: 'Theme' });
        const account = screen.getByRole('button', { name: /jane.doe@example.com/i });

        expect(screen.getByText('Theme')).toBeInTheDocument();
        expect(within(group).getAllByRole('radio')).toHaveLength(3);
        expect(
            group.compareDocumentPosition(account) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
        expect(screen.queryByRole('button', { name: /switch to/i })).not.toBeInTheDocument();
    });

    it('applies the theme picked in the Theme row', async () => {
        mockApi();
        await renderFooter();

        fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));

        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
    });

    it('cycles Light, Dark and System from one button in the collapsed rail (DTT-242)', async () => {
        localStorage.setItem(THEME_STORAGE_KEY, 'dark');
        mockApi();
        await renderFooter({ compact: true });

        expect(screen.queryByRole('radiogroup', { name: 'Theme' })).not.toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Theme: Dark. Change to System (light)' })
        );

        expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');

        fireEvent.click(
            screen.getByRole('button', { name: 'Theme: System (light). Change to Light' })
        );

        expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
        expect(document.documentElement.classList.contains('dark')).toBe(false);
        expect(
            screen.getByRole('button', { name: 'Theme: Light. Change to Dark' })
        ).toHaveAttribute('title', 'Theme: Light');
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
