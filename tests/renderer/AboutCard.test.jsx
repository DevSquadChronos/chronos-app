import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AboutCard from '@/renderer/components/settings/AboutCard';

afterEach(() => {
    cleanup();
    delete window.api;
});

describe('AboutCard', () => {
    it('renders the app name, version and copyright', async () => {
        window.api = {
            getAppInfo: vi.fn().mockResolvedValue({
                name: 'Chronos',
                version: '1.4.0',
                platform: 'darwin',
                copyright: '© 2026 DevSquad'
            })
        };

        render(<AboutCard />);

        await waitFor(() => expect(screen.getByText('Chronos')).toBeInTheDocument());
        expect(screen.getByText('1.4.0')).toBeInTheDocument();
        expect(screen.getByText('© 2026 DevSquad')).toBeInTheDocument();
    });
});
