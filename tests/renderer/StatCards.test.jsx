import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import StatCards from '@/components/timer/StatCards';
import { LOAD_STATUS } from '@/lib/status';

const SUMMARY = {
    todaySeconds: 11280,
    weekSeconds: 115920,
    previousWeekSeconds: 107880,
    monthSeconds: 231720,
    previousMonthSeconds: 223680
};

function renderCards(overrides = {}) {
    return render(
        <StatCards
            summary={SUMMARY}
            status={LOAD_STATUS.READY}
            stale={false}
            todayMs={SUMMARY.todaySeconds * 1000}
            onRetry={() => {}}
            {...overrides}
        />
    );
}

describe('StatCards', () => {
    afterEach(cleanup);

    it('names all three periods', () => {
        renderCards();

        expect(screen.getByText(/worked today/i)).toBeInTheDocument();
        expect(screen.getByText(/tracked this week/i)).toBeInTheDocument();
        expect(screen.getByText(/tracked this month/i)).toBeInTheDocument();
    });

    it("shows today's total from the live figure rather than the stored one", () => {
        renderCards({ todayMs: 3_600_000 });

        expect(screen.getByText('1h 0m')).toBeInTheDocument();
    });

    it('renders a zero total as 0m rather than blank', () => {
        renderCards({
            summary: { ...SUMMARY, weekSeconds: 0, previousWeekSeconds: 0 },
            todayMs: 0
        });

        expect(screen.getAllByText('0m').length).toBeGreaterThanOrEqual(2);
    });

    it('leaves the daily goal line off the today card', () => {
        renderCards();

        expect(screen.queryByText(/daily goal/i)).not.toBeInTheDocument();
    });

    it('shows skeletons while loading and no figures', () => {
        renderCards({ status: LOAD_STATUS.LOADING, summary: null, todayMs: 0 });

        expect(screen.queryByText(/vs\. last week/i)).not.toBeInTheDocument();
        expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
    });

    it('offers a retry when the figures are unavailable', () => {
        const onRetry = vi.fn();

        renderCards({ status: LOAD_STATUS.ERROR, summary: null, todayMs: 0, onRetry });

        fireEvent.click(screen.getByRole('button', { name: /try again/i }));
        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('keeps the figures and marks them out of date after a failed refresh', () => {
        renderCards({ stale: true });

        expect(screen.getByText('3h 8m')).toBeInTheDocument();
        expect(screen.getByText(/not up to date/i)).toBeInTheDocument();
    });

    it('states a gain against the previous week and month', () => {
        renderCards();

        expect(screen.getByText('32h 12m')).toBeInTheDocument();
        expect(screen.getByText(/\+2h 14m vs\. last week/i)).toBeInTheDocument();
        expect(screen.getByText('64h 22m')).toBeInTheDocument();
        expect(screen.getByText(/\+2h 14m vs\. last month/i)).toBeInTheDocument();
    });

    it('states a loss against the previous period', () => {
        renderCards({
            summary: { ...SUMMARY, weekSeconds: 3600, previousWeekSeconds: 7200 }
        });

        expect(screen.getByText(/−1h 0m vs\. last week/i)).toBeInTheDocument();
    });

    it('says there is nothing to compare against when the previous period is empty', () => {
        renderCards({
            summary: { ...SUMMARY, previousWeekSeconds: 0, previousMonthSeconds: 0 }
        });

        expect(screen.getByText(/no time tracked last week/i)).toBeInTheDocument();
        expect(screen.getByText(/no time tracked last month/i)).toBeInTheDocument();
        expect(screen.queryByText(/vs\. last week/i)).not.toBeInTheDocument();
    });

    it('reads out a three digit hour total without clipping', () => {
        renderCards({
            summary: { ...SUMMARY, monthSeconds: 3_599_940, previousMonthSeconds: 3_599_940 }
        });

        expect(screen.getByText('999h 59m')).toBeInTheDocument();
    });
});
