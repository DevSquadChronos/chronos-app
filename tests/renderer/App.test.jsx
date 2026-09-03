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
            })
        };
    });

    afterEach(() => {
        cleanup();
        delete window.api;
        document.documentElement.classList.remove('dark');
    });

    it('shows the app version once window.api resolves', async () => {
        render(<App />);

        expect(await screen.findByText('v0.1.0 — darwin')).toBeInTheDocument();
    });

    it('toggles dark mode when the button is clicked', () => {
        render(<App />);

        const toggle = screen.getByRole('button', { name: /dark mode/i });
        fireEvent.click(toggle);

        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(screen.getByRole('button', { name: /light mode/i })).toBeInTheDocument();
    });
});
