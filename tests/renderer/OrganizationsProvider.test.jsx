import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import { WithOrganizations } from './test-utils/providers';

const ORGANIZATIONS = [
    { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member', isCurrent: false },
    { id: 13, slug: 'orbit-works', name: 'OrbitWorks', role: 'admin', isCurrent: true }
];

let captured = null;

function Probe() {
    captured = useOrganizations();

    return null;
}

describe('OrganizationsProvider', () => {
    beforeEach(() => {
        captured = null;
        window.api = {
            organizations: {
                list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS }),
                setActive: vi.fn().mockResolvedValue({ ok: true })
            }
        };
    });

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('tells main which organization is active once the list loads', async () => {
        render(
            <WithOrganizations>
                <Probe />
            </WithOrganizations>
        );

        await waitFor(() =>
            expect(window.api.organizations.setActive).toHaveBeenCalledWith('orbit-works')
        );
    });

    it('tells main again when the member switches organization', async () => {
        render(
            <WithOrganizations>
                <Probe />
            </WithOrganizations>
        );

        await waitFor(() => expect(captured.activeOrganizationSlug).toBe('orbit-works'));

        act(() => captured.setActiveOrganizationId(12));

        await waitFor(() =>
            expect(window.api.organizations.setActive).toHaveBeenLastCalledWith('atlas-labs')
        );
    });

    it('does not report before the list has loaded', () => {
        window.api.organizations.list = vi.fn(() => new Promise(() => {}));

        render(
            <WithOrganizations>
                <Probe />
            </WithOrganizations>
        );

        expect(window.api.organizations.setActive).not.toHaveBeenCalled();
    });
});
