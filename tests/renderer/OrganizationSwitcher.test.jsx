import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OrganizationSwitcher from '@/renderer/components/sidebar/OrganizationSwitcher';

const ORGANIZATIONS = [
    { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member' },
    { id: 13, slug: 'orbit-works', name: 'OrbitWorks', role: 'admin' }
];

function renderSwitcher(props = {}) {
    return render(
        <OrganizationSwitcher
            organizations={ORGANIZATIONS}
            activeOrganizationId={13}
            onSelect={() => {}}
            {...props}
        />
    );
}

async function openMenu() {
    fireEvent.keyDown(screen.getByRole('button', { name: /OrbitWorks/ }), { key: 'ArrowDown' });

    return screen.findByRole('menu');
}

describe('OrganizationSwitcher', () => {
    afterEach(cleanup);

    it('renders nothing when the active organization is unknown', () => {
        const { container } = renderSwitcher({ activeOrganizationId: 999 });

        expect(container).toBeEmptyDOMElement();
    });

    it('shows the active organization on the trigger', () => {
        renderSwitcher();

        expect(screen.getByRole('button', { name: /OrbitWorks/ })).toBeInTheDocument();
    });

    it('lists every organization with its role', async () => {
        renderSwitcher();
        await openMenu();

        expect(screen.getByRole('menuitem', { name: /Atlas Labs/ }).textContent).toContain(
            'member'
        );
        expect(screen.getByRole('menuitem', { name: /OrbitWorks/ }).textContent).toContain('admin');
    });

    it('reports the picked organization', async () => {
        const onSelect = vi.fn();
        renderSwitcher({ onSelect });
        await openMenu();

        fireEvent.click(screen.getByRole('menuitem', { name: /Atlas Labs/ }));

        expect(onSelect).toHaveBeenCalledWith(12);
    });

    it('does not report a re-pick of the already active organization', async () => {
        const onSelect = vi.fn();
        renderSwitcher({ onSelect });
        await openMenu();

        fireEvent.click(screen.getByRole('menuitem', { name: /OrbitWorks/ }));

        expect(onSelect).not.toHaveBeenCalled();
    });
});
