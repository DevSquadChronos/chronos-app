import { describe, expect, it } from 'vitest';
import { buildTimelineRows } from '@/lib/timeline';

const DAY_START = new Date(2026, 8, 22, 0, 0, 0, 0).getTime();
const NOW = new Date(2026, 8, 22, 13, 0, 0, 0).getTime();

function entry(overrides = {}) {
    return {
        id: 1,
        startedAt: new Date(2026, 8, 22, 7, 54).toISOString(),
        endedAt: new Date(2026, 8, 22, 7, 58).toISOString(),
        trackedSeconds: 240,
        project: { id: 12, name: 'Claude Design' },
        task: { id: 907, title: 'New hours section' },
        ...overrides
    };
}

function build(entries, options = {}) {
    return buildTimelineRows(entries, { dayStart: DAY_START, now: NOW, ...options });
}

function firstTracked(rows) {
    return rows.find((row) => row.kind === 'tracked');
}

describe('buildTimelineRows', () => {
    it('produces no rows at all for a day with nothing tracked', () => {
        expect(build([])).toEqual([]);
    });

    it('keeps tracked rows in start order', () => {
        const rows = build([
            entry({ id: 3, startedAt: new Date(2026, 8, 22, 15, 0).toISOString() }),
            entry({ id: 1, startedAt: new Date(2026, 8, 22, 7, 54).toISOString() }),
            entry({ id: 2, startedAt: new Date(2026, 8, 22, 11, 30).toISOString() })
        ]);

        expect(rows.filter((row) => row.kind === 'tracked').map((row) => row.id)).toEqual([
            1, 2, 3
        ]);
    });

    it('carries the project and task onto the row', () => {
        const row = firstTracked(build([entry()]));

        expect(row).toMatchObject({
            kind: 'tracked',
            id: 1,
            projectId: 12,
            projectName: 'Claude Design',
            taskTitle: 'New hours section',
            durationMs: 240_000,
            running: false
        });
    });

    it('leaves the task title empty when the entry has none', () => {
        const row = firstTracked(build([entry({ task: null })]));

        expect(row.taskTitle).toBeNull();
    });

    it('clips an entry that started before the day to the day start', () => {
        const row = firstTracked(
            build([
                entry({
                    startedAt: new Date(2026, 8, 21, 23, 0).toISOString(),
                    trackedSeconds: 600
                })
            ])
        );

        expect(row.kind).toBe('tracked');
        expect(new Date(row.startedAt).getTime()).toBe(DAY_START);
    });

    it('marks an open entry as running and measures it against now', () => {
        const rows = build(
            [
                entry({
                    endedAt: null,
                    trackedSeconds: 60,
                    startedAt: new Date(2026, 8, 22, 12, 40).toISOString()
                })
            ],
            { runningSince: new Date(2026, 8, 22, 12, 40).getTime() }
        );

        const row = rows.at(-1);

        expect(row.running).toBe(true);
        expect(row.endedAt).toBeNull();
        expect(row.durationMs).toBe(20 * 60_000);
    });

    it('falls back to the stored seconds for an open entry with no running clock', () => {
        const rows = build([entry({ endedAt: null, trackedSeconds: 60 })]);

        expect(rows.at(-1).running).toBe(false);
        expect(rows.at(-1).durationMs).toBe(60_000);
    });

    it('gives every row a distinct key', () => {
        const rows = build([
            entry({ id: 1 }),
            entry({
                id: 2,
                startedAt: new Date(2026, 8, 22, 9, 40).toISOString(),
                endedAt: new Date(2026, 8, 22, 10, 42).toISOString()
            })
        ]);

        expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
    });
});
