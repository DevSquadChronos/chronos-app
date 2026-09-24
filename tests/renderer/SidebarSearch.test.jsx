import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import SidebarSearch from '@/renderer/components/sidebar/SidebarSearch';
import TimerWorkspaceProvider from '@/renderer/contexts/TimerWorkspaceProvider';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];
const TASKS = [
    {
        id: 501,
        title: 'Offline sync',
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0
    }
];

function mockApi({ tasks = TASKS } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: { list: vi.fn().mockResolvedValue({ ok: true, tasks }) },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            onStateChanged: vi.fn(() => () => {})
        }
    };
}

async function renderSearch() {
    const result = render(
        <TimerWorkspaceProvider>
            <SidebarSearch />
        </TimerWorkspaceProvider>
    );

    await act(async () => {});
    await act(async () => {});

    return result;
}

describe('SidebarSearch', () => {
    beforeEach(() => mockApi());

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('renders an input with a placeholder inviting a project or task search', async () => {
        await renderSearch();

        expect(screen.getByPlaceholderText(/search projects & tasks/i)).toBeInTheDocument();
    });

    it('reports the typed value', async () => {
        await renderSearch();

        const input = screen.getByPlaceholderText(/search projects & tasks/i);
        fireEvent.change(input, { target: { value: 'retry' } });

        expect(input).toHaveValue('retry');
    });

    it('renders nothing when there are no tasks to search', async () => {
        mockApi({ tasks: [] });
        await renderSearch();

        expect(screen.queryByPlaceholderText(/search projects & tasks/i)).not.toBeInTheDocument();
    });

    it('hides the clear button while the search is empty', async () => {
        await renderSearch();

        expect(screen.queryByRole('button', { name: /clear search/i })).not.toBeInTheDocument();
    });

    it('offers a trailing button to clear a non-empty search', async () => {
        await renderSearch();

        const input = screen.getByPlaceholderText(/search projects & tasks/i);
        fireEvent.change(input, { target: { value: 'retry' } });

        fireEvent.click(screen.getByRole('button', { name: /clear search/i }));

        expect(input).toHaveValue('');
    });
});
