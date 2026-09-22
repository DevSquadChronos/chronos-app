import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import TimelineTable from '@/components/timer/TimelineTable';
import { LOAD_STATUS } from '@/lib/status';

const ROWS = [
    {
        kind: 'tracked',
        id: 1,
        startedAt: new Date(2026, 8, 22, 7, 54).toISOString(),
        endedAt: new Date(2026, 8, 22, 7, 58).toISOString(),
        durationMs: 240_000,
        projectId: 12,
        projectName: 'Claude Design',
        taskTitle: 'New hours section',
        running: false
    },
    {
        kind: 'tracked',
        id: 2,
        startedAt: new Date(2026, 8, 22, 9, 40).toISOString(),
        endedAt: new Date(2026, 8, 22, 10, 42).toISOString(),
        durationMs: 3_720_000,
        projectId: 12,
        projectName: 'Claude Design',
        taskTitle: 'UI Audit',
        running: false
    }
];

const GAP_ROW = {
    kind: 'gap',
    id: 'gap:0',
    startedAt: new Date(2026, 8, 22, 7, 58).toISOString(),
    endedAt: new Date(2026, 8, 22, 9, 40).toISOString(),
    durationMs: 6_120_000
};

function renderTable(overrides = {}) {
    return render(
        <TimelineTable
            rows={ROWS}
            status={LOAD_STATUS.READY}
            stale={false}
            onRetry={() => {}}
            onEdit={() => {}}
            {...overrides}
        />
    );
}

describe('TimelineTable', () => {
    afterEach(cleanup);

    it('names the section', () => {
        renderTable();

        expect(screen.getByText(/today's timeline/i)).toBeInTheDocument();
    });

    it('renders exactly one project column', () => {
        renderTable();

        expect(screen.getAllByRole('columnheader', { name: /^project$/i })).toHaveLength(1);
    });

    it('does not render the delete or resume actions from the design', () => {
        renderTable();

        expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /resume/i })).not.toBeInTheDocument();
    });

    it('renders one row per entry, in order', () => {
        renderTable();

        const rows = screen.getAllByRole('row').slice(1);

        expect(rows).toHaveLength(2);
        expect(within(rows[0]).getByText('New hours section')).toBeInTheDocument();
        expect(within(rows[1]).getByText('UI Audit')).toBeInTheDocument();
    });

    it('shows the start, end and duration of a tracked row', () => {
        renderTable();

        const row = screen.getAllByRole('row')[1];

        expect(within(row).getByText('7:54')).toBeInTheDocument();
        expect(within(row).getByText('7:58')).toBeInTheDocument();
        expect(within(row).getByText('4m')).toBeInTheDocument();
    });

    it('renders a duration under a minute as 0m rather than blank', () => {
        renderTable({ rows: [{ ...ROWS[0], durationMs: 400 }] });

        expect(screen.getByText('0m')).toBeInTheDocument();
    });

    it('marks a running row as running instead of showing an end time', () => {
        renderTable({
            rows: [{ ...ROWS[0], endedAt: null, running: true }]
        });

        const row = screen.getAllByRole('row')[1];

        expect(within(row).queryByText('7:58')).not.toBeInTheDocument();
        expect(within(row).getByText(/running/i)).toBeInTheDocument();
    });

    it('renders a dash in the task cell when the entry has no task', () => {
        renderTable({ rows: [{ ...ROWS[0], taskTitle: null }] });

        expect(screen.getByText('—')).toBeInTheDocument();
    });

    it('shows skeletons while loading and no figures', () => {
        renderTable({ rows: [], status: LOAD_STATUS.LOADING });

        expect(screen.queryByRole('row')).not.toBeInTheDocument();
        expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
    });

    it('says nothing was tracked when the day is empty', () => {
        renderTable({ rows: [], status: LOAD_STATUS.EMPTY });

        expect(screen.getByText(/no time tracked today/i)).toBeInTheDocument();
        expect(screen.queryByRole('row')).not.toBeInTheDocument();
    });

    it('offers a retry when the timeline is unavailable', () => {
        const onRetry = vi.fn();

        renderTable({ rows: [], status: LOAD_STATUS.ERROR, onRetry });

        fireEvent.click(screen.getByRole('button', { name: /try again/i }));
        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('keeps the rows and marks them out of date after a failed refresh', () => {
        renderTable({ stale: true });

        expect(screen.getByText('New hours section')).toBeInTheDocument();
        expect(screen.getByText(/not up to date/i)).toBeInTheDocument();
    });

    it('reads Not Working in place of a project and task on a gap row', () => {
        renderTable({ rows: [GAP_ROW] });

        const row = screen.getAllByRole('row')[1];

        expect(within(row).getAllByText(/not working/i)).toHaveLength(2);
    });

    it('shows the span and duration of a gap row', () => {
        renderTable({ rows: [GAP_ROW] });

        const row = screen.getAllByRole('row')[1];

        expect(within(row).getByText('7:58')).toBeInTheDocument();
        expect(within(row).getByText('9:40')).toBeInTheDocument();
        expect(within(row).getByText('1h 42m')).toBeInTheDocument();
    });

    it('offers no control at all on a gap row', () => {
        renderTable({ rows: [GAP_ROW] });

        const row = screen.getAllByRole('row')[1];

        expect(within(row).queryByRole('button')).not.toBeInTheDocument();
    });

    it('renders gap rows subordinate to tracked rows', () => {
        renderTable({ rows: [GAP_ROW, ...ROWS] });

        const rows = screen.getAllByRole('row');

        expect(rows[1].className).toContain('text-muted-foreground');
        expect(rows[2].className).not.toContain('text-muted-foreground');
    });

    it('offers an edit control naming the row on a tracked row', () => {
        renderTable();

        expect(
            screen.getByRole('button', { name: /edit entry for new hours section/i })
        ).toBeInTheDocument();
    });

    it('names the edit control after the project when the entry has no task', () => {
        renderTable({ rows: [{ ...ROWS[0], taskTitle: null }] });

        expect(
            screen.getByRole('button', { name: /edit entry for claude design/i })
        ).toBeInTheDocument();
    });

    it('calls onEdit with the row it belongs to', () => {
        const onEdit = vi.fn();

        renderTable({ onEdit });

        fireEvent.click(screen.getByRole('button', { name: /edit entry for ui audit/i }));

        expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 2, projectId: 12 }));
    });
});
