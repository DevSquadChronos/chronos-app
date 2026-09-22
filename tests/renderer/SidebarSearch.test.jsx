import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import SidebarSearch from '@/components/sidebar/SidebarSearch';

function renderSearch(props = {}) {
    return render(<SidebarSearch value="" onChange={() => {}} {...props} />);
}

describe('SidebarSearch', () => {
    afterEach(cleanup);

    it('renders an input with a placeholder inviting a project or task search', () => {
        renderSearch();

        expect(screen.getByPlaceholderText(/search projects & tasks/i)).toBeInTheDocument();
    });

    it('reports the typed value', () => {
        const onChange = vi.fn();
        renderSearch({ onChange });

        fireEvent.change(screen.getByPlaceholderText(/search projects & tasks/i), {
            target: { value: 'retry' }
        });

        expect(onChange).toHaveBeenCalledWith('retry');
    });

    it('renders nothing when told to hide', () => {
        renderSearch({ hidden: true });

        expect(screen.queryByPlaceholderText(/search projects & tasks/i)).not.toBeInTheDocument();
    });

    it('hides the clear button while the search is empty', () => {
        renderSearch({ value: '' });

        expect(screen.queryByRole('button', { name: /clear search/i })).not.toBeInTheDocument();
    });

    it('offers a trailing button to clear a non-empty search', () => {
        const onChange = vi.fn();
        renderSearch({ value: 'retry', onChange });

        fireEvent.click(screen.getByRole('button', { name: /clear search/i }));

        expect(onChange).toHaveBeenCalledWith('');
    });
});
