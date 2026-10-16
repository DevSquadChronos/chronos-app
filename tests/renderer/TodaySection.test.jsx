import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import TodaySection from '@/renderer/components/sidebar/TodaySection';
import SidebarSearch from '@/renderer/components/sidebar/SidebarSearch';
import { WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];
const TASKS = [
    {
        id: 501,
        title: 'Offline sync',
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0,
        lastTrackedAt: null
    }
];

function mockApi() {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: { list: vi.fn().mockResolvedValue({ ok: true, tasks: TASKS }) },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            onStateChanged: vi.fn(() => () => {})
        }
    };
}

async function renderSection() {
    const result = render(
        <WithTimerWorkspace>
            <SidebarSearch />
            <TodaySection />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});

    return result;
}

describe('TodaySection', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('heads the section with Today', async () => {
        mockApi();
        await renderSection();

        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/^today$/i);
    });

    it('offers a New task action that is not available yet', async () => {
        mockApi();
        await renderSection();

        expect(screen.getByRole('button', { name: /new task/i })).toBeDisabled();
    });

    it('explains how to plan the day while nothing is planned', async () => {
        mockApi();
        await renderSection();

        expect(screen.getByText('Pin an item to plan it')).toBeInTheDocument();
        expect(
            screen.getByText(
                'Pin or drag tasks here for the rest of today. You can start any task without planning it.'
            )
        ).toBeInTheDocument();
    });

    it('steps aside while the member is searching', async () => {
        mockApi();
        await renderSection();

        fireEvent.change(screen.getByPlaceholderText('Search projects & tasks'), {
            target: { value: 'sync' }
        });

        expect(screen.queryByText('Pin an item to plan it')).not.toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: /today/i })).not.toBeInTheDocument();
    });
});
