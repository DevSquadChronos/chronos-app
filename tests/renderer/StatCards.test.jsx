import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StatCards from '@/renderer/components/timer/StatCards';
import { WithTimerWorkspace } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];

const SUMMARY = {
    todaySeconds: 11280,
    weekSeconds: 115920,
    previousWeekSeconds: 107880,
    monthSeconds: 231720,
    previousMonthSeconds: 223680
};

function trackingSnapshot(overrides = {}) {
    return {
        sessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'acme',
        task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
        status: 'paused',
        startedAt: '2026-01-01T00:00:00.000Z',
        durationMs: 3_600_000,
        runningSince: null,
        syncState: 'synced',
        dailyBaselineMs: 0,
        ...overrides
    };
}

let trackingStateCallback;

async function renderCards({ summary = SUMMARY, tracking = null, getMock } = {}) {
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
        timeSummary: {
            get: getMock ?? vi.fn().mockResolvedValue({ ok: true, summary })
        }
    };

    const result = render(
        <WithTimerWorkspace>
            <StatCards />
        </WithTimerWorkspace>
    );

    await act(async () => {});

    return result;
}

describe('StatCards', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
        trackingStateCallback = undefined;
    });

    it('names all three periods', async () => {
        await renderCards();

        expect(screen.getByText(/worked today/i)).toBeInTheDocument();
        expect(screen.getByText(/tracked this week/i)).toBeInTheDocument();
        expect(screen.getByText(/tracked this month/i)).toBeInTheDocument();
    });

    it("shows today's total from the live figure rather than the stored one", async () => {
        await renderCards({
            summary: { ...SUMMARY, todaySeconds: 0 },
            tracking: trackingSnapshot()
        });

        expect(screen.getByText('1h 0m')).toBeInTheDocument();
    });

    it('renders a zero total as 0m rather than blank', async () => {
        await renderCards({
            summary: { ...SUMMARY, todaySeconds: 0, weekSeconds: 0, previousWeekSeconds: 0 }
        });

        expect(screen.getAllByText('0m').length).toBeGreaterThanOrEqual(2);
    });

    it.each([
        [0, '0% of 8h daily goal', '0'],
        [4 * 3600, '50% of 8h daily goal', '50'],
        [9 * 3600, '113% of 8h daily goal', '100']
    ])(
        'shows progress toward the 8h daily goal for %is tracked today (DTT-204)',
        async (todaySeconds, meta, barValue) => {
            await renderCards({ summary: { ...SUMMARY, todaySeconds } });

            expect(screen.getByText(meta)).toBeInTheDocument();
            expect(
                screen.getByRole('progressbar', { name: 'Worked today progress' })
            ).toHaveAttribute('aria-valuenow', barValue);
        }
    );

    it('counts the live session toward the daily goal (DTT-204)', async () => {
        await renderCards({
            summary: { ...SUMMARY, todaySeconds: 0 },
            tracking: trackingSnapshot({ durationMs: 2 * 3_600_000 })
        });

        expect(screen.getByText('25% of 8h daily goal')).toBeInTheDocument();
    });

    it('leaves the goal bar off while the figures are unavailable (DTT-204)', async () => {
        await renderCards({ getMock: vi.fn().mockResolvedValue({ ok: false, error: {} }) });

        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
        expect(screen.queryByText(/daily goal/i)).not.toBeInTheDocument();
    });

    it('shows skeletons while loading and no figures', async () => {
        await renderCards({ getMock: vi.fn(() => new Promise(() => {})) });

        expect(screen.queryByText(/vs\. last week/i)).not.toBeInTheDocument();
        expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
    });

    it('offers a retry when the figures are unavailable', async () => {
        const get = vi.fn().mockResolvedValue({ ok: false, error: {} });
        await renderCards({ getMock: get });

        fireEvent.click(screen.getByRole('button', { name: /try again/i }));

        await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    });

    it('keeps the figures and marks them out of date after a failed refresh', async () => {
        const get = vi
            .fn()
            .mockResolvedValueOnce({ ok: true, summary: SUMMARY })
            .mockResolvedValueOnce({ ok: false, error: {} });
        await renderCards({ getMock: get });

        expect(screen.getByText('3h 8m')).toBeInTheDocument();

        await act(async () => {
            trackingStateCallback(trackingSnapshot({ status: 'running' }));
        });

        expect(await screen.findByText(/not up to date/i)).toBeInTheDocument();
        expect(screen.getByText('3h 8m')).toBeInTheDocument();
    });

    it('states a gain against the previous week and month', async () => {
        await renderCards();

        expect(screen.getByText('32h 12m')).toBeInTheDocument();
        expect(screen.getByText(/\+2h 14m vs\. last week/i)).toBeInTheDocument();
        expect(screen.getByText('64h 22m')).toBeInTheDocument();
        expect(screen.getByText(/\+2h 14m vs\. last month/i)).toBeInTheDocument();
    });

    it('states a loss against the previous period', async () => {
        await renderCards({
            summary: { ...SUMMARY, weekSeconds: 3600, previousWeekSeconds: 7200 }
        });

        expect(screen.getByText(/−1h 0m vs\. last week/i)).toBeInTheDocument();
    });

    it('says there is nothing to compare against when the previous period is empty', async () => {
        await renderCards({
            summary: { ...SUMMARY, previousWeekSeconds: 0, previousMonthSeconds: 0 }
        });

        expect(screen.getByText(/no time tracked last week/i)).toBeInTheDocument();
        expect(screen.getByText(/no time tracked last month/i)).toBeInTheDocument();
        expect(screen.queryByText(/vs\. last week/i)).not.toBeInTheDocument();
    });

    it('reads out a three digit hour total without clipping', async () => {
        await renderCards({
            summary: { ...SUMMARY, monthSeconds: 3_599_940, previousMonthSeconds: 3_599_940 }
        });

        expect(screen.getByText('999h 59m')).toBeInTheDocument();
    });

    it('renders a sub-minute total as <1m on every card', async () => {
        await renderCards({
            summary: { ...SUMMARY, todaySeconds: 45, weekSeconds: 30, monthSeconds: 50 }
        });

        expect(screen.getAllByText('<1m')).toHaveLength(3);
    });

    it('states a sub-minute difference against the previous period as <1m', async () => {
        await renderCards({
            summary: {
                ...SUMMARY,
                weekSeconds: 7230,
                previousWeekSeconds: 7200,
                monthSeconds: 7200,
                previousMonthSeconds: 7230
            }
        });

        expect(screen.getByText(/\+<1m vs\. last week/i)).toBeInTheDocument();
        expect(screen.getByText(/−<1m vs\. last month/i)).toBeInTheDocument();
    });

    it("shows <1m for today's live total during the first minute of tracking", async () => {
        await renderCards({
            summary: { ...SUMMARY, todaySeconds: 0 },
            tracking: trackingSnapshot({ durationMs: 20_000 })
        });

        expect(screen.getByText('<1m')).toBeInTheDocument();
    });

    it('never shows a seconds unit on any card', async () => {
        const { container } = await renderCards({
            summary: {
                todaySeconds: 12,
                weekSeconds: 45,
                previousWeekSeconds: 20,
                monthSeconds: 59,
                previousMonthSeconds: 1
            }
        });

        expect(container.textContent).not.toMatch(/\d+s\b/);
    });
});
