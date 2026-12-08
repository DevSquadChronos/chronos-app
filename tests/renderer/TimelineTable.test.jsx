import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TimelineTable from '@/renderer/components/timer/TimelineTable';
import { WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];

const ENTRIES = [
    {
        id: 1,
        startedAt: new Date(2026, 8, 22, 7, 54).toISOString(),
        endedAt: new Date(2026, 8, 22, 7, 58).toISOString(),
        trackedSeconds: 240,
        project: { id: 12, name: 'Claude Design' },
        task: { title: 'New hours section' }
    },
    {
        id: 2,
        startedAt: new Date(2026, 8, 22, 9, 40).toISOString(),
        endedAt: new Date(2026, 8, 22, 10, 42).toISOString(),
        trackedSeconds: 3_720,
        project: { id: 12, name: 'Claude Design' },
        task: { title: 'UI Audit' }
    }
];

const ADJACENT_ENTRIES = [ENTRIES[0], { ...ENTRIES[1], startedAt: ENTRIES[0].endedAt }];

const SESSION_ID = '0d6d7f8e-1a2b-4c3d-9e0f-112233445566';

function trackingSnapshot(overrides = {}) {
    return {
        sessionId: SESSION_ID,
        organizationSlug: 'acme',
        task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
        status: 'running',
        startedAt: new Date(2026, 8, 22, 7, 54).toISOString(),
        durationMs: 0,
        runningSince: new Date(2026, 8, 22, 7, 54).getTime(),
        syncState: 'synced',
        dailyBaselineMs: 0,
        ...overrides
    };
}

let trackingStateCallback;

async function renderTable({ entries = ENTRIES, tracking = null, listMock } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: { list: vi.fn().mockResolvedValue({ ok: true, tasks: [] }) },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking }),
            onStateChanged: vi.fn((callback) => {
                trackingStateCallback = callback;

                return () => {};
            })
        },
        timeEntries: {
            list: listMock ?? vi.fn().mockResolvedValue({ ok: true, entries }),
            openProject: vi.fn().mockResolvedValue(undefined)
        }
    };

    const result = render(
        <WithTimerWorkspace>
            <TimelineTable />
        </WithTimerWorkspace>
    );

    await act(async () => {});

    return result;
}

describe('TimelineTable', () => {
    beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        vi.setSystemTime(new Date(2026, 8, 22, 12, 0, 0));
    });

    afterEach(() => {
        vi.useRealTimers();
        cleanup();
        delete window.api;
        trackingStateCallback = undefined;
    });

    it('names the section', async () => {
        await renderTable();

        expect(screen.getByText(/today's timeline/i)).toBeInTheDocument();
    });

    it('renders exactly one project column', async () => {
        await renderTable();

        expect(screen.getAllByRole('columnheader', { name: /^project$/i })).toHaveLength(1);
    });

    it('does not render the delete or resume actions from the design', async () => {
        await renderTable();

        expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /resume/i })).not.toBeInTheDocument();
    });

    it('renders one row per entry, newest first (DTT-204)', async () => {
        await renderTable({ entries: ADJACENT_ENTRIES });

        const titles = screen
            .getAllByRole('row')
            .slice(1)
            .map((row) => row.textContent);
        const olderIndex = titles.findIndex((text) => text.includes('New hours section'));
        const newerIndex = titles.findIndex((text) => text.includes('UI Audit'));

        expect(newerIndex).toBeGreaterThanOrEqual(0);
        expect(olderIndex).toBeGreaterThan(newerIndex);
    });

    it('labels the columns Project, Task, Started, Ended and Total (DTT-204)', async () => {
        await renderTable();

        expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
            'Project',
            'Task',
            'Started',
            'Ended',
            'Total',
            'Action'
        ]);
    });

    it('leaves the time between entries out of the table (DTT-204)', async () => {
        await renderTable();

        expect(screen.queryByText(/not working/i)).not.toBeInTheDocument();
        expect(screen.getAllByRole('row')).toHaveLength(1 + ENTRIES.length + 1);
    });

    it('adds up the listed entries in a Total row (DTT-204)', async () => {
        await renderTable();

        const totalRow = screen.getByText('Total', { selector: 'td' }).closest('tr');

        expect(within(totalRow).getByText('1h 6m')).toBeInTheDocument();
    });

    it('counts the entries and names the day under the heading (DTT-204)', async () => {
        await renderTable();

        expect(screen.getByText('2 entries · September 22')).toBeInTheDocument();
    });

    it('marks each project with a color swatch (DTT-204)', async () => {
        await renderTable();

        const row = screen.getByText('New hours section').closest('tr');

        expect(row.querySelector('[data-slot="project-swatch"]')).toHaveStyle({
            backgroundColor: 'var(--series-1)'
        });
    });

    it('shows the start, end and duration of a tracked row', async () => {
        await renderTable();

        const row = screen.getByText('New hours section').closest('tr');

        expect(within(row).getByText('7:54')).toBeInTheDocument();
        expect(within(row).getByText('7:58')).toBeInTheDocument();
        expect(within(row).getByText('4m')).toBeInTheDocument();
    });

    it('renders a zero duration as 0m rather than blank', async () => {
        await renderTable({ entries: [{ ...ENTRIES[0], trackedSeconds: 0 }] });

        const row = screen.getByText('New hours section').closest('tr');

        expect(within(row).getByText('0m')).toBeInTheDocument();
    });

    it('renders a tracked duration under a minute as <1m', async () => {
        await renderTable({ entries: [{ ...ENTRIES[0], trackedSeconds: 30 }] });

        const row = screen.getByText('New hours section').closest('tr');

        expect(within(row).getByText('<1m')).toBeInTheDocument();
        expect(row.textContent).not.toMatch(/\d+s\b/);
    });

    it('renders a running row under a minute as <1m', async () => {
        const runningSince = new Date(2026, 8, 22, 11, 59, 30).getTime();
        await renderTable({
            entries: [
                {
                    ...ENTRIES[0],
                    startedAt: new Date(runningSince).toISOString(),
                    endedAt: null,
                    clientSessionId: SESSION_ID
                }
            ],
            tracking: trackingSnapshot({ runningSince })
        });

        const row = screen.getByText('New hours section').closest('tr');

        expect(row).toHaveAttribute('data-running', 'true');
        expect(within(row).getByText('<1m')).toBeInTheDocument();
    });

    it('marks a running row as running instead of showing an end time', async () => {
        await renderTable({
            entries: [{ ...ENTRIES[0], endedAt: null, clientSessionId: SESSION_ID }],
            tracking: trackingSnapshot()
        });

        const row = screen.getByText('New hours section').closest('tr');

        expect(row).toHaveAttribute('data-running', 'true');
        expect(within(row).queryByText('7:58')).not.toBeInTheDocument();
        expect(within(row).getByText('—')).toBeInTheDocument();
        expect(within(row).getByText('4h 6m')).toBeInTheDocument();
    });

    it('shows a switch at once while the list still has the previous task open (DTT-211)', async () => {
        const switchedAt = new Date(2026, 8, 22, 11, 30).getTime();
        await renderTable({
            entries: [
                {
                    ...ENTRIES[1],
                    startedAt: new Date(2026, 8, 22, 11, 0).toISOString(),
                    endedAt: null,
                    trackedSeconds: 30
                }
            ],
            tracking: trackingSnapshot({
                sessionId: 'next-session',
                startedAt: new Date(switchedAt).toISOString(),
                runningSince: switchedAt
            })
        });

        expect(document.querySelectorAll('tr[data-running="true"]')).toHaveLength(1);

        const previous = screen.getByText('UI Audit').closest('tr');
        const current = screen.getByText('Offline sync').closest('tr');

        expect(within(previous).getByText('11:30')).toBeInTheDocument();
        expect(previous).not.toHaveAttribute('data-running');
        expect(current).toHaveAttribute('data-running', 'true');
        expect(within(current).getByText('30m')).toBeInTheDocument();
    });

    it('renders a dash in the task cell when the entry has no task', async () => {
        await renderTable({ entries: [{ ...ENTRIES[0], task: null }] });

        expect(screen.getByText('—')).toBeInTheDocument();
    });

    it('shows skeletons while loading and no figures', async () => {
        await renderTable({ listMock: vi.fn(() => new Promise(() => {})) });

        expect(screen.queryByRole('row')).not.toBeInTheDocument();
        expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
    });

    it('says nothing was tracked when the day is empty', async () => {
        await renderTable({ entries: [] });

        expect(screen.getByText('No time tracked today')).toBeInTheDocument();
        expect(
            screen.getByText('Start a task from the sidebar and its entries show up here.')
        ).toBeInTheDocument();
        expect(screen.getByText('No entries yet')).toBeInTheDocument();
        expect(screen.queryByRole('row')).not.toBeInTheDocument();
    });

    it('offers a retry when the timeline is unavailable', async () => {
        const list = vi.fn().mockResolvedValue({ ok: false, error: {} });
        await renderTable({ listMock: list });

        fireEvent.click(screen.getByRole('button', { name: /try again/i }));

        await vi.waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    });

    it('keeps the rows and marks them out of date after a failed refresh', async () => {
        const list = vi
            .fn()
            .mockResolvedValueOnce({ ok: true, entries: ENTRIES })
            .mockResolvedValueOnce({ ok: false, error: {} });
        await renderTable({ listMock: list });

        expect(screen.getByText('New hours section')).toBeInTheDocument();

        await act(async () => {
            trackingStateCallback(trackingSnapshot());
        });

        expect(await screen.findByText(/not up to date/i)).toBeInTheDocument();
        expect(screen.getByText('New hours section')).toBeInTheDocument();
    });

    it('offers an edit control naming the row on a tracked row', async () => {
        await renderTable();

        expect(
            screen.getByRole('button', { name: /edit entry for new hours section/i })
        ).toBeInTheDocument();
    });

    it('names the edit control after the project when the entry has no task', async () => {
        await renderTable({ entries: [{ ...ENTRIES[0], task: null }] });

        expect(
            screen.getByRole('button', { name: /edit entry for claude design/i })
        ).toBeInTheDocument();
    });

    it('calls the project-edit bridge with the row it belongs to', async () => {
        await renderTable();

        fireEvent.click(screen.getByRole('button', { name: /edit entry for ui audit/i }));

        expect(window.api.timeEntries.openProject).toHaveBeenCalledWith('acme', 12);
    });
});
