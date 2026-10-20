import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import type { TimelineEntry } from '@/contracts/time-entries';

const listRecentTaskRecords = vi.fn();
const readTimeEntries = vi.fn();

vi.mock('@/main/services/recent-tracked-tasks', () => ({
    listRecentTaskRecords: (...args: unknown[]) => listRecentTaskRecords(...args)
}));

vi.mock('@/main/services/time-entries', () => ({
    readTimeEntries: (...args: unknown[]) => readTimeEntries(...args)
}));

const NOW = new Date(2026, 9, 9, 14, 0);

function at(day: number, hours: number, minutes = 0): string {
    return new Date(2026, 9, day, hours, minutes).toISOString();
}

function entry(taskId: number | null, startedAt: string, trackedSeconds: number): TimelineEntry {
    return {
        id: Math.floor(Math.random() * 1_000_000) + 1,
        startedAt,
        endedAt: null,
        trackedSeconds,
        project: { id: 1, name: 'Chronos' },
        task: taskId === null ? null : { id: taskId, title: `Task ${taskId}` }
    };
}

async function read() {
    const { readRecentDayTotals } = await import('@/main/services/recent-day-totals');

    return readRecentDayTotals('token-123', 'atlas-labs', NOW);
}

describe('recent day totals service', () => {
    beforeEach(() => {
        listRecentTaskRecords.mockReset();
        readTimeEntries.mockReset();
        readTimeEntries.mockResolvedValue({ ok: true, value: [] });
    });

    it('does not reach the backend when every recent task was tracked today', async () => {
        listRecentTaskRecords.mockReturnValue([{ taskId: 501, lastTrackedAt: at(9, 8) }]);

        expect(await read()).toEqual({ ok: true, value: [] });
        expect(readTimeEntries).not.toHaveBeenCalled();
    });

    it('asks for the window from the oldest past day up to the start of today', async () => {
        listRecentTaskRecords.mockReturnValue([
            { taskId: 501, lastTrackedAt: at(8, 17) },
            { taskId: 502, lastTrackedAt: at(6, 9, 30) }
        ]);

        await read();

        expect(readTimeEntries).toHaveBeenCalledWith('token-123', 'atlas-labs', {
            from: new Date(2026, 9, 6).toISOString(),
            to: new Date(2026, 9, 9).toISOString()
        });
    });

    it('leaves out tasks last tracked more than 44 days ago', async () => {
        listRecentTaskRecords.mockReturnValue([
            { taskId: 501, lastTrackedAt: at(8, 17) },
            { taskId: 502, lastTrackedAt: new Date(2026, 7, 20, 10).toISOString() }
        ]);

        await read();

        expect(readTimeEntries).toHaveBeenCalledWith('token-123', 'atlas-labs', {
            from: new Date(2026, 9, 8).toISOString(),
            to: new Date(2026, 9, 9).toISOString()
        });
    });

    it('sums each task only over the entries on its own last tracked day', async () => {
        listRecentTaskRecords.mockReturnValue([
            { taskId: 501, lastTrackedAt: at(8, 17) },
            { taskId: 502, lastTrackedAt: at(6, 9) }
        ]);
        readTimeEntries.mockResolvedValue({
            ok: true,
            value: [
                entry(501, at(8, 9), 3600),
                entry(501, at(8, 17), 2760),
                entry(501, at(6, 10), 900),
                entry(502, at(6, 9), 2520),
                entry(502, at(7, 9), 60),
                entry(null, at(8, 11), 999)
            ]
        });

        expect(await read()).toEqual({
            ok: true,
            value: [
                { taskId: 501, day: '2026-10-08', trackedSeconds: 6360 },
                { taskId: 502, day: '2026-10-06', trackedSeconds: 2520 }
            ]
        });
    });

    it('skips a recent task with no entry on its day', async () => {
        listRecentTaskRecords.mockReturnValue([{ taskId: 501, lastTrackedAt: at(8, 17) }]);
        readTimeEntries.mockResolvedValue({ ok: true, value: [entry(777, at(8, 9), 600)] });

        expect(await read()).toEqual({ ok: true, value: [] });
    });

    it('passes a backend failure through untouched', async () => {
        listRecentTaskRecords.mockReturnValue([{ taskId: 501, lastTrackedAt: at(8, 17) }]);
        readTimeEntries.mockResolvedValue({
            ok: false,
            error: { code: TASKS_ERROR_CODE.NETWORK_ERROR }
        });

        expect(await read()).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.NETWORK_ERROR }
        });
    });
});
