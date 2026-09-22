import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import SidebarFooter from '@/components/sidebar/SidebarFooter';

function mockApi() {
    window.api = {
        auth: {
            signOut: vi.fn().mockResolvedValue({ ok: true })
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            pause: vi.fn()
        }
    };
}

function renderFooter(props = {}) {
    return render(<SidebarFooter email="jane.doe@example.com" onSignedOut={() => {}} {...props} />);
}

async function openMenu() {
    fireEvent.keyDown(screen.getByRole('button', { name: /jane.doe@example.com/i }), {
        key: 'ArrowDown'
    });
    return screen.findByRole('menu');
}

describe('SidebarFooter', () => {
    beforeEach(() => mockApi());

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('derives a display name from the email when no name is given', () => {
        renderFooter();

        expect(screen.getByText('Jane Doe')).toBeInTheDocument();
        expect(screen.getByText('jane.doe@example.com')).toBeInTheDocument();
    });

    it('prefers an explicit name over one derived from the email', () => {
        renderFooter({ name: 'Jane D.' });

        expect(screen.getByText('Jane D.')).toBeInTheDocument();
    });

    it('opens a menu with Settings, the theme toggle, and Log out', async () => {
        renderFooter();
        await openMenu();

        expect(screen.getByRole('menuitem', { name: /settings/i })).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: /switch to dark mode/i })).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: /log out/i })).toBeInTheDocument();
    });

    it('reports the toggle and keeps the menu open so the flipped label is visible', async () => {
        const onToggleDark = vi.fn();
        renderFooter({ onToggleDark });
        await openMenu();

        fireEvent.click(screen.getByRole('menuitem', { name: /switch to dark mode/i }));

        expect(onToggleDark).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('menu')).toBeInTheDocument();
    });

    it('labels the toggle by the current theme', async () => {
        renderFooter({ dark: true });
        await openMenu();

        expect(screen.getByRole('menuitem', { name: /switch to light mode/i })).toBeInTheDocument();
    });

    it('opens the sign-out confirmation from the menu', async () => {
        renderFooter();
        await openMenu();

        fireEvent.click(screen.getByRole('menuitem', { name: /log out/i }));

        expect(await screen.findByRole('dialog')).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Sign out?' })).toBeInTheDocument();
    });

    it('reports the outcome once sign-out is confirmed', async () => {
        const onSignedOut = vi.fn();
        renderFooter({ onSignedOut });

        fireEvent.keyDown(screen.getByRole('button', { name: /jane.doe@example.com/i }), {
            key: 'ArrowDown'
        });
        fireEvent.click(await screen.findByRole('menuitem', { name: /log out/i }));
        await screen.findByRole('dialog');

        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

        await waitFor(() => expect(onSignedOut).toHaveBeenCalledTimes(1));
    });
});
