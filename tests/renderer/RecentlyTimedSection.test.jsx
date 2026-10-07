import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import RecentlyTimedSection from '@/renderer/components/sidebar/RecentlyTimedSection';
import SidebarTree from '@/renderer/components/sidebar/SidebarTree';
import { WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];

const TASKS = [
    {
        id: 501,
        title: 'Offline sync',
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0,
        lastTrackedAt: '2026-09-22T09:00:00.000Z'
    },
    {
        id: 502,
        title: 'Retry queue',
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0,
        lastTrackedAt: '2026-09-22T11:00:00.000Z'
    },
    {
        id: 503,
        title: 'Dark mode audit',
        project: { id: 9, name: 'Atlas Redesign' },
        trackedSecondsToday: 0,
        lastTrackedAt: null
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

async function renderSection() {
    const result = render(
        <WithTimerWorkspace>
            <RecentlyTimedSection />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});

    return result;
}

function taskButtons() {
    return screen
        .getAllByRole('button')
        .filter((button) => button.getAttribute('aria-expanded') === null);
}

describe('RecentlyTimedSection', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('lists only tasks that have been tracked, most recent first', async () => {
        mockApi();
        await renderSection();

        expect(taskButtons().map((button) => button.textContent)).toEqual([
            expect.stringContaining('Retry queue'),
            expect.stringContaining('Offline sync')
        ]);
        expect(screen.queryByText(/Dark mode audit/)).not.toBeInTheDocument();
    });

    it('groups entries under a project header instead of a per-task label', async () => {
        mockApi();
        await renderSection();

        expect(screen.getByText('Mobile App')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Offline sync/ }).textContent).not.toContain(
            'Mobile App'
        );
    });

    it('shows a separate header per project when recent tasks span projects', async () => {
        mockApi({
            tasks: [
                { ...TASKS[0], lastTrackedAt: '2026-09-22T09:00:00.000Z' },
                {
                    id: 503,
                    title: 'Dark mode audit',
                    project: { id: 9, name: 'Atlas Redesign' },
                    trackedSecondsToday: 0,
                    lastTrackedAt: '2026-09-22T10:00:00.000Z'
                }
            ]
        });
        await renderSection();

        expect(screen.getByText('Mobile App')).toBeInTheDocument();
        expect(screen.getByText('Atlas Redesign')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();
    });

    it('marks the picked task as selected', async () => {
        mockApi();
        await renderSection();

        fireEvent.click(screen.getByRole('button', { name: /Retry queue/ }));

        expect(screen.getByRole('button', { name: /Retry queue/ })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
    });

    it('renders nothing when no task has ever been tracked', async () => {
        mockApi({ tasks: TASKS.map((task) => ({ ...task, lastTrackedAt: null })) });
        const { container } = await renderSection();

        expect(container).toBeEmptyDOMElement();
    });

    it('caps the list at a small fixed number of entries', async () => {
        const many = Array.from({ length: 8 }, (_, index) => ({
            id: index + 1,
            title: `Task ${index + 1}`,
            project: { id: 1, name: 'Mobile App' },
            trackedSecondsToday: 0,
            lastTrackedAt: new Date(2026, 8, 22, index).toISOString()
        }));
        mockApi({ tasks: many });

        await renderSection();

        expect(taskButtons()).toHaveLength(5);
    });

    it('lets the member collapse a recent project group, like the projects section', async () => {
        mockApi();
        await renderSection();

        expect(screen.getByRole('button', { name: 'Retry queue' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(screen.queryByRole('button', { name: 'Retry queue' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(screen.getByRole('button', { name: 'Retry queue' })).toBeInTheDocument();
    });

    it('keeps the open project group open when a different one is opened', async () => {
        mockApi({
            tasks: [
                { ...TASKS[0], lastTrackedAt: '2026-09-22T09:00:00.000Z' },
                {
                    id: 503,
                    title: 'Dark mode audit',
                    project: { id: 9, name: 'Atlas Redesign' },
                    trackedSecondsToday: 0,
                    lastTrackedAt: '2026-09-22T10:00:00.000Z'
                }
            ]
        });
        await renderSection();

        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Offline sync' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Mobile App/ }));

        expect(screen.getByRole('button', { name: 'Offline sync' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
    });

    it('keeps its expanded state independent from the Projects section', async () => {
        mockApi();
        render(
            <WithTimerWorkspace>
                <div data-testid="recent">
                    <RecentlyTimedSection />
                </div>
                <div data-testid="projects">
                    <SidebarTree />
                </div>
            </WithTimerWorkspace>
        );
        await act(async () => {});
        await act(async () => {});

        const recent = within(screen.getByTestId('recent'));
        const projects = within(screen.getByTestId('projects'));

        expect(recent.getByRole('button', { name: 'Retry queue' })).toBeInTheDocument();
        expect(projects.queryByRole('button', { name: 'Retry queue' })).not.toBeInTheDocument();

        fireEvent.click(projects.getByRole('button', { name: /Atlas Redesign/ }));
        fireEvent.click(recent.getByRole('button', { name: /Mobile App/ }));

        expect(projects.getByRole('button', { name: 'Dark mode audit' })).toBeInTheDocument();
        expect(projects.queryByRole('button', { name: 'Retry queue' })).not.toBeInTheDocument();
        expect(recent.queryByRole('button', { name: 'Retry queue' })).not.toBeInTheDocument();
    });
});
