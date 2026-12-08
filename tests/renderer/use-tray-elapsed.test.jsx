import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useTrayElapsed from '@/renderer/hooks/use-tray-elapsed';

const START = new Date('2026-10-05T10:00:00.000Z').getTime();

function session(overrides = {}) {
    return {
        taskId: 1,
        taskTitle: 'Task',
        projectName: 'Project',
        durationMs: 12_000,
        runningSince: START - 3_400,
        dailyBaselineMs: 300_000,
        ...overrides
    };
}

let latest;

function Probe({ value, status }) {
    latest = useTrayElapsed(value, status);

    return null;
}

describe('useTrayElapsed', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(START);
        latest = undefined;
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it('returns zero without a session', () => {
        render(<Probe value={null} status="idle" />);

        expect(latest).toBe(0);
    });

    it('adds the open time to the baseline and the closed duration while running', () => {
        render(<Probe value={session()} status="running" />);

        expect(latest).toBe(300_000 + 12_000 + 3_400);
    });

    it('ticks on the second boundary of the session start, not on mount time', () => {
        render(<Probe value={session()} status="running" />);
        const first = latest;

        act(() => {
            vi.advanceTimersByTime(599);
        });
        expect(latest).toBe(first);

        act(() => {
            vi.advanceTimersByTime(1);
        });
        expect(latest).toBe(300_000 + 12_000 + 4_000);

        act(() => {
            vi.advanceTimersByTime(1_000);
        });
        expect(latest).toBe(300_000 + 12_000 + 5_000);
    });

    it('does not restart the phase when only an unrelated field of the session changes', () => {
        const { rerender } = render(<Probe value={session()} status="running" />);

        act(() => {
            vi.advanceTimersByTime(300);
        });
        rerender(<Probe value={session({ taskTitle: 'Renamed' })} status="running" />);

        act(() => {
            vi.advanceTimersByTime(300);
        });

        expect(latest).toBe(300_000 + 12_000 + 4_000);
    });

    it('restarts from the new runningSince when it changes', () => {
        const { rerender } = render(<Probe value={session()} status="running" />);

        rerender(<Probe value={session({ runningSince: START - 100 })} status="running" />);

        expect(latest).toBe(300_000 + 12_000 + 100);

        act(() => {
            vi.advanceTimersByTime(900);
        });
        expect(latest).toBe(300_000 + 12_000 + 1_000);
    });

    it('shows a frozen value and schedules nothing while paused', () => {
        render(<Probe value={session({ runningSince: null })} status="paused" />);

        expect(latest).toBe(300_000 + 12_000);
        expect(vi.getTimerCount()).toBe(0);

        act(() => {
            vi.advanceTimersByTime(5_000);
        });
        expect(latest).toBe(300_000 + 12_000);
    });

    it('clears the timer on unmount', () => {
        const { unmount } = render(<Probe value={session()} status="running" />);

        expect(vi.getTimerCount()).toBe(1);

        unmount();

        expect(vi.getTimerCount()).toBe(0);
    });
});
