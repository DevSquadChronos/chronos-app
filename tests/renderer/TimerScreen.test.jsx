import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import TimerScreen from '@/screens/TimerScreen';

const ORGANIZATIONS = [
    { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member', isCurrent: false },
    { id: 13, slug: 'orbit-works', name: 'OrbitWorks', role: 'admin', isCurrent: true }
];

function mockApi({ organizations = ORGANIZATIONS } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations })
        }
    };
}

describe('TimerScreen organizations', () => {
    beforeEach(() => {
        mockApi();
    });

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('opens on the organization flagged as current', async () => {
        render(<TimerScreen email="member@example.com" />);

        expect(await screen.findByRole('button', { name: /OrbitWorks/ })).toBeInTheDocument();
    });

    it('falls back to the first organization when none is flagged current', async () => {
        mockApi({
            organizations: ORGANIZATIONS.map((organization) => ({
                ...organization,
                isCurrent: false
            }))
        });

        render(<TimerScreen email="member@example.com" />);

        expect(await screen.findByRole('button', { name: /Atlas Labs/ })).toBeInTheDocument();
    });

    it('shows an empty state when the member belongs to no organization', async () => {
        mockApi({ organizations: [] });

        render(<TimerScreen email="member@example.com" />);

        expect(await screen.findByText(/no organizations/i)).toBeInTheDocument();
    });
});
