import { describe, expect, it } from 'vitest';
import { buildTimelineRows } from '@/renderer/lib/timeline';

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
                    startedAt: new Date(2026, 8, 22, 12, 40).toISOString(),
                    clientSessionId: 'session-b'
                })
            ],
            { tracking: tracking() }
        );

        const row = rows.at(-1);

        expect(row.running).toBe(true);
        expect(row.endedAt).toBeNull();
        expect(row.durationMs).toBe(20 * 60_000);
    });

    it('closes an open entry with no running clock after its stored seconds', () => {
        const rows = build([entry({ endedAt: null, trackedSeconds: 60 })]);

        expect(rows.at(-1).running).toBe(false);
        expect(rows.at(-1).endedAt).toBe(new Date(2026, 8, 22, 7, 55).toISOString());
        expect(rows.at(-1).durationMs).toBe(60_000);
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
            const tracked = rows.filter((row) => row.kind === 'tracked');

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
            const tracked = rows.filter((row) => row.kind === 'tracked');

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

            expect(rows.filter((row) => row.kind === 'tracked').map((row) => row.id)).toEqual([11]);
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
            expect(rows.filter((row) => row.kind === 'tracked')).toHaveLength(1);
        });

        it('places gaps between local and recorded rows alike', () => {
            const rows = build([
                entry({
                    id: 10,
                    startedAt: new Date(2026, 8, 22, 0, 0).toISOString(),
                    endedAt: new Date(2026, 8, 22, 9, 0).toISOString()
                }),
                entry({
                    id: -1,
                    startedAt: new Date(2026, 8, 22, 9, 30).toISOString(),
                    endedAt: new Date(2026, 8, 22, 10, 0).toISOString(),
                    project: { id: null, name: 'Claude Design' },
                    clientSessionId: 'session-a'
                })
            ]);

            expect(rows.map((row) => [row.kind, row.id])).toEqual([
                ['tracked', 10],
                ['gap', `gap:${new Date(2026, 8, 22, 9, 0).getTime()}`],
                ['tracked', -1]
            ]);
        });

        it('counts the current session when placing gaps', () => {
            const rows = build(
                [
                    entry({
                        id: 1,
                        startedAt: new Date(2026, 8, 22, 0, 0).toISOString(),
                        endedAt: new Date(2026, 8, 22, 12, 0).toISOString()
                    })
                ],
                { tracking: tracking() }
            );

            expect(rows.map((row) => row.kind)).toEqual(['tracked', 'gap', 'tracked']);
            expect(rows[1].endedAt).toBe(new Date(2026, 8, 22, 12, 40).toISOString());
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

    describe('gap rows', () => {
        it('spans the untracked time between two stretches', () => {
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

            const gaps = rows.filter((row) => row.kind === 'gap');

            expect(gaps).toHaveLength(2);
            expect(new Date(gaps[1].startedAt).getHours()).toBe(7);
            expect(new Date(gaps[1].endedAt).getHours()).toBe(9);
            expect(gaps[1].durationMs).toBe(102 * 60_000);
        });

        it('covers midnight up to the first stretch of the day', () => {
            const [leading] = build([entry()]);

            expect(leading.kind).toBe('gap');
            expect(new Date(leading.startedAt).getTime()).toBe(DAY_START);
            expect(new Date(leading.endedAt).getHours()).toBe(7);
            expect(leading.durationMs).toBe((7 * 60 + 54) * 60_000);
        });

        it('emits no leading gap when the first stretch starts at midnight', () => {
            const rows = build([
                entry({
                    startedAt: new Date(2026, 8, 22, 0, 0).toISOString(),
                    endedAt: new Date(2026, 8, 22, 0, 30).toISOString()
                })
            ]);

            expect(rows.filter((row) => row.kind === 'gap')).toHaveLength(0);
        });

        it('emits no gap between contiguous stretches', () => {
            const rows = build([
                entry({
                    id: 1,
                    startedAt: new Date(2026, 8, 22, 0, 0).toISOString(),
                    endedAt: new Date(2026, 8, 22, 7, 54).toISOString()
                }),
                entry({
                    id: 2,
                    startedAt: new Date(2026, 8, 22, 7, 54).toISOString(),
                    endedAt: new Date(2026, 8, 22, 7, 58).toISOString()
                })
            ]);

            expect(rows.filter((row) => row.kind === 'gap')).toHaveLength(0);
        });

        it('emits no gap when stretches overlap', () => {
            const rows = build([
                entry({
                    id: 1,
                    startedAt: new Date(2026, 8, 22, 0, 0).toISOString(),
                    endedAt: new Date(2026, 8, 22, 8, 0).toISOString()
                }),
                entry({
                    id: 2,
                    startedAt: new Date(2026, 8, 22, 7, 54).toISOString(),
                    endedAt: new Date(2026, 8, 22, 9, 0).toISOString()
                })
            ]);

            expect(rows.filter((row) => row.kind === 'gap')).toHaveLength(0);
        });

        it('emits no gap for an untracked span shorter than a minute', () => {
            const rows = build([
                entry({
                    id: 1,
                    startedAt: new Date(2026, 8, 22, 0, 0).toISOString(),
                    endedAt: new Date(2026, 8, 22, 7, 54, 0).toISOString()
                }),
                entry({
                    id: 2,
                    startedAt: new Date(2026, 8, 22, 7, 54, 59).toISOString(),
                    endedAt: new Date(2026, 8, 22, 8, 30).toISOString()
                })
            ]);

            expect(rows.filter((row) => row.kind === 'gap')).toHaveLength(0);
        });

        it('emits a gap for an untracked span of exactly a minute', () => {
            const rows = build([
                entry({
                    id: 1,
                    startedAt: new Date(2026, 8, 22, 0, 0).toISOString(),
                    endedAt: new Date(2026, 8, 22, 7, 54).toISOString()
                }),
                entry({
                    id: 2,
                    startedAt: new Date(2026, 8, 22, 7, 55).toISOString(),
                    endedAt: new Date(2026, 8, 22, 8, 30).toISOString()
                })
            ]);

            expect(rows.filter((row) => row.kind === 'gap')).toHaveLength(1);
        });

        it('emits no leading gap when the day opens with less than a minute untracked', () => {
            const rows = build([
                entry({
                    startedAt: new Date(2026, 8, 22, 0, 0, 30).toISOString(),
                    endedAt: new Date(2026, 8, 22, 1, 0).toISOString()
                })
            ]);

            expect(rows.filter((row) => row.kind === 'gap')).toHaveLength(0);
        });

        it('still hands the suppressed seconds to the next row rather than losing them', () => {
            const rows = build([
                entry({
                    id: 1,
                    startedAt: new Date(2026, 8, 22, 0, 0).toISOString(),
                    endedAt: new Date(2026, 8, 22, 7, 54, 0).toISOString()
                }),
                entry({
                    id: 2,
                    startedAt: new Date(2026, 8, 22, 7, 54, 30).toISOString(),
                    endedAt: new Date(2026, 8, 22, 8, 30).toISOString()
                })
            ]);

            expect(rows).toHaveLength(2);
            expect(rows.every((row) => row.kind === 'tracked')).toBe(true);
        });

        it('never emits a trailing gap between the last stretch and now', () => {
            const rows = build([
                entry({
                    startedAt: new Date(2026, 8, 22, 0, 0).toISOString(),
                    endedAt: new Date(2026, 8, 22, 9, 0).toISOString()
                })
            ]);

            expect(rows.at(-1).kind).toBe('tracked');
        });

        it('emits nothing after an open stretch', () => {
            const rows = build(
                [
                    entry({
                        startedAt: new Date(2026, 8, 22, 0, 0).toISOString(),
                        endedAt: null,
                        clientSessionId: 'session-b'
                    })
                ],
                { tracking: tracking({ runningSince: new Date(2026, 8, 22, 0, 0).getTime() }) }
            );

            expect(rows.at(-1).kind).toBe('tracked');
            expect(rows.at(-1).running).toBe(true);
        });

        it('carries no project, task or action data', () => {
            const [leading] = build([entry()]);

            expect(leading.projectId).toBeUndefined();
            expect(leading.projectName).toBeUndefined();
            expect(leading.taskTitle).toBeUndefined();
        });

        it('gives every gap a key distinct from every entry id', () => {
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

            expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
        });

        it('leaves no gap and no overlap across the whole day', () => {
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

            expect(new Date(rows[0].startedAt).getTime()).toBe(DAY_START);

            for (let index = 1; index < rows.length; index++) {
                expect(rows[index].startedAt).toBe(rows[index - 1].endedAt);
            }
        });
    });
});
