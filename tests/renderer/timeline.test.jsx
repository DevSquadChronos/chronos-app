import { describe, expect, it } from 'vitest';
import { buildTimelineRows, projectColor } from '@/renderer/lib/timeline';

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

function tracking(overrides = {}) {
    return {
        sessionId: 'session-b',
        status: 'running',
        runningSince: new Date(2026, 8, 22, 12, 40).getTime(),
        task: { id: 908, title: 'Release notes', projectName: 'Claude Design' },
        ...overrides
    };
}

function build(entries, options = {}) {
    return buildTimelineRows(entries, { dayStart: DAY_START, now: NOW, ...options });
}

function firstTracked(rows) {
    return rows[0];
}

describe('buildTimelineRows', () => {
    it('produces no rows at all for a day with nothing tracked', () => {
        expect(build([])).toEqual([]);
    });

    it('lists the newest entry first (DTT-204)', () => {
        const rows = build([
            entry({ id: 3, startedAt: new Date(2026, 8, 22, 15, 0).toISOString() }),
            entry({ id: 1, startedAt: new Date(2026, 8, 22, 7, 54).toISOString() }),
            entry({ id: 2, startedAt: new Date(2026, 8, 22, 11, 30).toISOString() })
        ]);

        expect(rows.map((row) => row.id)).toEqual([3, 2, 1]);
    });

    it('lists only tracked entries, with no row for the time between them (DTT-204)', () => {
        const rows = build([
            entry({
                id: 1,
                startedAt: new Date(2026, 8, 22, 7, 54).toISOString(),
                endedAt: new Date(2026, 8, 22, 7, 58).toISOString()
            }),
            entry({
                id: 2,
                startedAt: new Date(2026, 8, 22, 9, 40).toISOString(),
                endedAt: new Date(2026, 8, 22, 10, 42).toISOString()
            })
        ]);

        expect(rows.map((row) => row.id)).toEqual([2, 1]);
        expect(rows.every((row) => row.projectId !== undefined)).toBe(true);
    });

    it('carries the project and task onto the row', () => {
        const row = firstTracked(build([entry()]));

        expect(row).toMatchObject({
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

    it('shows a PTO entry with no project as a PTO row that never runs', () => {
        const pto = entry({
            id: 217,
            source: 'pto',
            project: null,
            task: null,
            startedAt: new Date(2026, 8, 22, 0, 0).toISOString(),
            endedAt: new Date(2026, 8, 22, 8, 0).toISOString(),
            trackedSeconds: 28_800
        });
        let rows;

        expect(() => {
            rows = build([pto], { tracking: tracking() });
        }).not.toThrow();

        const row = rows.find((candidate) => candidate.id === 217);

        expect(row).toMatchObject({
            projectId: null,
            projectName: 'PTO',
            taskTitle: null,
            isPto: true,
            running: false,
            durationMs: 28_800_000
        });
    });

    it('does not flag a regular entry as PTO', () => {
        expect(firstTracked(build([entry({ source: 'timer' })])).isPto).toBe(false);
        expect(firstTracked(build([entry()])).isPto).toBe(false);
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

        expect(new Date(row.startedAt).getTime()).toBe(DAY_START);
    });

    it('marks an open entry as running and measures it against now', () => {
        const rows = build(
            [
                entry({
                    endedAt: null,
                    trackedSeconds: 60,
                    startedAt: new Date(2026, 8, 22, 12, 40).toISOString(),
                    clientSessionId: 'session-b'
                })
            ],
            { tracking: tracking() }
        );

        const row = rows[0];

        expect(row.running).toBe(true);
        expect(row.endedAt).toBeNull();
        expect(row.durationMs).toBe(20 * 60_000);
    });

    it('closes an open entry with no running clock after its stored seconds', () => {
        const rows = build([entry({ endedAt: null, trackedSeconds: 60 })]);

        expect(rows[0].running).toBe(false);
        expect(rows[0].endedAt).toBe(new Date(2026, 8, 22, 7, 55).toISOString());
        expect(rows[0].durationMs).toBe(60_000);
    });

    describe('current session (DTT-211)', () => {
        it('never runs the current clock on an open entry of another session', () => {
            const rows = build(
                [
                    entry({
                        id: 10,
                        startedAt: new Date(2026, 8, 22, 12, 0).toISOString(),
                        endedAt: null,
                        trackedSeconds: 30
                    }),
                    entry({
                        id: -2,
                        startedAt: new Date(2026, 8, 22, 12, 40).toISOString(),
                        endedAt: null,
                        trackedSeconds: 0,
                        clientSessionId: 'session-b'
                    })
                ],
                { tracking: tracking() }
            );
            const tracked = [...rows].reverse();

            expect(tracked.map((row) => [row.id, row.running])).toEqual([
                [10, false],
                [-2, true]
            ]);
            expect(tracked[0].endedAt).toBe(new Date(2026, 8, 22, 12, 40).toISOString());
            expect(tracked[0].durationMs).toBe(40 * 60_000);
        });

        it('adds the current session when the list has not caught up with it yet', () => {
            const rows = build(
                [
                    entry({
                        id: 10,
                        startedAt: new Date(2026, 8, 22, 12, 0).toISOString(),
                        endedAt: null,
                        trackedSeconds: 30,
                        clientSessionId: 'session-a'
                    })
                ],
                { tracking: tracking() }
            );
            const tracked = [...rows].reverse();

            expect(tracked).toHaveLength(2);
            expect(tracked[0]).toMatchObject({ id: 10, running: false });
            expect(tracked[0].endedAt).toBe(new Date(2026, 8, 22, 12, 40).toISOString());
            expect(tracked[1]).toMatchObject({
                id: 'live:session-b',
                startedAt: new Date(2026, 8, 22, 12, 40).toISOString(),
                endedAt: null,
                projectId: null,
                projectName: 'Claude Design',
                taskTitle: 'Release notes',
                durationMs: 20 * 60_000,
                running: true
            });
        });

        it('does not add the current session twice when the list already has it', () => {
            const rows = build(
                [
                    entry({
                        id: 11,
                        startedAt: new Date(2026, 8, 22, 12, 40).toISOString(),
                        endedAt: null,
                        trackedSeconds: 0,
                        clientSessionId: 'session-b'
                    })
                ],
                { tracking: tracking() }
            );

            expect(rows.map((row) => row.id)).toEqual([11]);
        });

        it('runs nothing while the current session is paused', () => {
            const rows = build(
                [
                    entry({
                        startedAt: new Date(2026, 8, 22, 12, 0).toISOString(),
                        endedAt: new Date(2026, 8, 22, 12, 30).toISOString(),
                        clientSessionId: 'session-b'
                    })
                ],
                { tracking: tracking({ status: 'paused', runningSince: null }) }
            );

            expect(rows.some((row) => row.running)).toBe(false);
            expect(rows).toHaveLength(1);
        });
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

describe('projectColor (DTT-204)', () => {
    it('gives the same project the same color every time', () => {
        expect(projectColor(12)).toBe(projectColor(12));
    });

    it('picks every color from the series palette', () => {
        const colors = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(projectColor));

        for (const color of colors) {
            expect(color).toMatch(/^var\(--series-[1-6]\)$/);
        }

        expect(colors.size).toBeGreaterThan(1);
    });
});
