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

    it.each([
        ['a failed result', { ok: false }],
        ['an empty result', undefined]
    ])('reports an error and no active organization for %s', async (_label, result) => {
        window.api.organizations.list = vi.fn().mockResolvedValue(result);

        render(
            <WithOrganizations>
                <Probe />
            </WithOrganizations>
        );

        await waitFor(() => expect(captured.status).toBe('error'));
        expect(captured.organizations).toEqual([]);
        expect(captured.activeOrganizationSlug).toBeNull();
        expect(window.api.organizations.setActive).not.toHaveBeenCalled();
    });

    it('does not report a list that arrives after the provider unmounted', async () => {
        let resolveList;
        window.api.organizations.list = vi.fn(
            () => new Promise((resolve) => (resolveList = resolve))
        );

        const { unmount } = render(
            <WithOrganizations>
                <Probe />
            </WithOrganizations>
        );
        unmount();

        await act(async () => resolveList({ ok: true, organizations: ORGANIZATIONS }));

        expect(window.api.organizations.setActive).not.toHaveBeenCalled();
    });

    it('falls back to the first organization when none is marked current', async () => {
        window.api.organizations.list = vi.fn().mockResolvedValue({
            ok: true,
            organizations: ORGANIZATIONS.map((organization) => ({
                ...organization,
                isCurrent: false
            }))
        });

        render(
            <WithOrganizations>
                <Probe />
            </WithOrganizations>
        );

        await waitFor(() =>
            expect(window.api.organizations.setActive).toHaveBeenCalledWith('atlas-labs')
        );
    });

    it('reports no active organization when the member belongs to none', async () => {
        window.api.organizations.list = vi.fn().mockResolvedValue({ ok: true, organizations: [] });

        render(
            <WithOrganizations>
                <Probe />
            </WithOrganizations>
        );

        await waitFor(() => expect(captured.status).toBe('ready'));
        expect(captured.activeOrganizationSlug).toBeNull();
        expect(window.api.organizations.setActive).toHaveBeenCalledWith(null);
    });

    it('stays loading when the desktop bridge is missing', () => {
        delete window.api;

        render(
            <WithOrganizations>
                <Probe />
            </WithOrganizations>
        );

        expect(captured.status).toBe('loading');
    });

    it('still loads when the bridge cannot report the active organization', async () => {
        delete window.api.organizations.setActive;

        render(
            <WithOrganizations>
                <Probe />
            </WithOrganizations>
        );

        await waitFor(() => expect(captured.status).toBe('ready'));
        expect(captured.activeOrganizationSlug).toBe('orbit-works');
    });
});
