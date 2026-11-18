import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TodaySection from '@/renderer/components/sidebar/TodaySection';
import TimerPanel from '@/renderer/components/timer/TimerPanel';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { WithKeyboardShortcuts, WithTimerWorkspace } from './test-utils/providers';

const MINUTE_S = 60;
const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];

function task(overrides = {}) {
    return {
        id: 42,
        title: 'Design system audit',
        project: { id: 7, name: 'Website' },
        trackedSecondsToday: 106 * MINUTE_S,
        trackedSecondsAllTime: 106 * MINUTE_S,
        lastTrackedAt: null,
        requestedBy: null,
        pinnedToday: true,
        timebox: null,
        ...overrides
    };
}

function timebox(overrides = {}) {
    return {
        taskId: 42,
        limitSeconds: 180 * MINUTE_S,
        counts: 'today',
        onLimit: 'notify',
        warnBeforeLimit: true,
        warningSent: false,
        limitSent: false,
        ...overrides
    };
}

function snapshot(dailyBaselineMs, runningSince = Date.now()) {
    return {
        sessionId: 's-1',
        organizationSlug: 'acme',
        task: { id: 42, title: 'Design system audit', projectName: 'Website' },
        status: 'running',
        startedAt: new Date(runningSince).toISOString(),
        durationMs: 0,
        runningSince,
        syncState: 'synced',
        dailyBaselineMs
    };
}

function mockApi({ tasks, tracking = null }) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: {
            list: vi.fn().mockResolvedValue({ ok: true, tasks }),
            setPinned: vi.fn()
        },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking }),
            onStateChanged: vi.fn(() => () => {})
        },
        timebox: { onAlert: vi.fn(() => () => {}) }
    };
}

let opened = null;

function SheetSpy() {
    opened = useTimerWorkspace().timebox.sheet;

    return null;
}

async function renderPanel() {
    render(
        <WithTimerWorkspace>
            <WithKeyboardShortcuts>
                <TimerPanel />
                <SheetSpy />
            </WithKeyboardShortcuts>
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});
}

async function renderToday() {
    render(
        <WithTimerWorkspace>
            <TodaySection />
        </WithTimerWorkspace>
    );

    await act(async () => {});
    await act(async () => {});
}

function heroButton() {
    return within(screen.getByRole('region', { name: 'Timer' })).getByRole('button', {
        name: /timebox for this task/
    });
}

describe('timebox on the Timer hero', () => {
    beforeEach(() => {
        localStorage.clear();
        opened = null;
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        delete window.api;
    });

    it('shows nothing without a task in the hero', async () => {
        mockApi({ tasks: [task()] });

        await renderPanel();

        expect(screen.queryByRole('button', { name: /timebox for this task/ })).toBeNull();
    });

    it('invites to set a timebox when the task has none, and opens the sheet for it', async () => {
        mockApi({ tasks: [task()], tracking: snapshot(106 * 60_000) });

        await renderPanel();

        const button = heroButton();
        expect(button).toHaveAccessibleName('Set a timebox for this task');
        expect(button).toHaveTextContent('Set timebox');

        await act(async () => fireEvent.click(button));

        expect(opened).toEqual({ open: true, taskId: 42 });
    });

    it('shows the time left on a Today timebox', async () => {
        mockApi({
            tasks: [task({ timebox: timebox() })],
            tracking: snapshot(106 * 60_000)
        });

        await renderPanel();

        expect(heroButton()).toHaveAccessibleName('Edit timebox for this task');
        expect(heroButton()).toHaveTextContent('1h 14m left');
    });

    it('shows the time over in the danger colour', async () => {
        mockApi({
            tasks: [task({ timebox: timebox({ limitSeconds: 90 * MINUTE_S }) })],
            tracking: snapshot(106 * 60_000)
        });

        await renderPanel();

        expect(heroButton()).toHaveTextContent('16m over');
        expect(heroButton().className).toContain('text-danger-400');
    });

    it('counts time before today for an All time timebox', async () => {
        mockApi({
            tasks: [
                task({
                    trackedSecondsToday: 10 * MINUTE_S,
                    trackedSecondsAllTime: 100 * MINUTE_S,
                    timebox: timebox({ counts: 'all_time', limitSeconds: 120 * MINUTE_S })
                })
            ],
            tracking: snapshot(10 * 60_000)
        });

        await renderPanel();

        expect(heroButton()).toHaveTextContent('20m left');
    });

    it('ticks down while the timer runs', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        mockApi({
            tasks: [task({ timebox: timebox() })],
            tracking: snapshot(106 * 60_000)
        });

        await renderPanel();
        expect(heroButton()).toHaveTextContent('1h 14m left');

        await act(async () => vi.advanceTimersByTime(60_000));

        expect(heroButton()).toHaveTextContent('1h 13m left');
    });
});

describe('timebox on the Today plan', () => {
    beforeEach(() => localStorage.clear());

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('shows tracked time against the limit', async () => {
        mockApi({ tasks: [task({ timebox: timebox() })] });

        await renderToday();

        expect(screen.getByText('1h 46m / 3h')).toBeInTheDocument();
    });

    it('shows a dash under a minute', async () => {
        mockApi({ tasks: [task({ trackedSecondsToday: 20, timebox: timebox() })] });

        await renderToday();

        expect(screen.getByText('— / 3h')).toBeInTheDocument();
    });

    it('shows all-time usage for an All time timebox', async () => {
        mockApi({
            tasks: [
                task({
                    trackedSecondsToday: 10 * MINUTE_S,
                    trackedSecondsAllTime: 725 * MINUTE_S,
                    timebox: timebox({ counts: 'all_time', limitSeconds: 900 * MINUTE_S })
                })
            ]
        });

        await renderToday();

        expect(screen.getByText('12h 5m / 15h')).toBeInTheDocument();
    });

    it('keeps the plain label without a timebox', async () => {
        mockApi({ tasks: [task()] });

        await renderToday();

        expect(screen.getByText('1h 46m')).toBeInTheDocument();
    });
});
