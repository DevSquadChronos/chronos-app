import { describe, expect, it } from 'vitest';
import { localTimelineEntries, mergeTimelineEntries } from '@/main/services/tracking/timeline';
import type { TimelineEntry } from '@/contracts/time-entries';

const SESSION_A = 'session-a';
const SESSION_B = 'session-b';

function session(
    clientSessionId: string,
    taskId: number,
    periods: { startedAt: string; endedAt: string | null }[]
) {
    return {
        clientSessionId,
        taskId,
        taskTitle: `Task ${taskId}`,
        projectName: 'Mobile App',
        periods
    };
}

function server(
    id: number,
    taskId: number,
    startedAt: string,
    endedAt: string | null,
    trackedSeconds: number
): TimelineEntry {
    return {
        id,
        startedAt,
        endedAt,
        trackedSeconds,
        project: { id: 12, name: 'Mobile App' },
        task: { id: taskId, title: `Task ${taskId}` },
        clientSessionId: null
    };
}

function local(
    id: number,
    clientSessionId: string,
    taskId: number,
    startedAt: string,
    endedAt: string | null,
    trackedSeconds: number
): TimelineEntry {
    return {
        id,
        startedAt,
        endedAt,
        trackedSeconds,
        project: { id: null, name: 'Mobile App' },
        task: { id: taskId, title: `Task ${taskId}` },
        clientSessionId
    };
}

describe('localTimelineEntries', () => {
    it('lists the closed periods of closed sessions and every period of the live one', () => {
        const entries = localTimelineEntries({
            closed: [
                session(SESSION_A, 501, [
                    { startedAt: '2026-10-22T09:00:00.000Z', endedAt: '2026-10-22T09:05:00.000Z' },
                    { startedAt: '2026-10-22T09:10:00.000Z', endedAt: null }
                ])
            ],
            live: session(SESSION_B, 502, [
                { startedAt: '2026-10-22T09:20:00.000Z', endedAt: '2026-10-22T09:21:00.000Z' },
                { startedAt: '2026-10-22T09:30:00.000Z', endedAt: null }
            ])
        });

        expect(entries).toEqual([
            local(-1, SESSION_A, 501, '2026-10-22T09:00:00.000Z', '2026-10-22T09:05:00.000Z', 300),
            local(-2, SESSION_B, 502, '2026-10-22T09:20:00.000Z', '2026-10-22T09:21:00.000Z', 60),
            local(-3, SESSION_B, 502, '2026-10-22T09:30:00.000Z', null, 0)
        ]);
    });

    it('leaves out periods that ended before today (DTT-211)', () => {
        const entries = localTimelineEntries({
            closed: [],
            live: session(SESSION_B, 502, [
                { startedAt: '2026-10-21T22:00:00.000Z', endedAt: '2026-10-21T22:30:00.000Z' },
                { startedAt: '2026-10-21T23:50:00.000Z', endedAt: null }
            ]),
            dayStart: Date.parse('2026-10-22T00:00:00.000Z')
        });

        expect(entries.map((entry) => entry.startedAt)).toEqual(['2026-10-21T23:50:00.000Z']);
    });

    it('lists nothing without sessions', () => {
        expect(localTimelineEntries({ closed: [], live: null })).toEqual([]);
    });
});

describe('mergeTimelineEntries', () => {
    it('keeps a local period the server does not know yet', () => {
        const row = local(
            -1,
            SESSION_A,
            501,
            '2026-10-22T09:00:00.000Z',
            '2026-10-22T09:05:00.000Z',
            300
        );

        expect(mergeTimelineEntries({ server: [], local: [row] }).entries).toEqual([row]);
    });

    it('keeps a server entry with no local period untouched', () => {
        const row = server(10, 501, '2026-10-22T08:00:00.000Z', '2026-10-22T08:30:00.000Z', 1800);

        expect(mergeTimelineEntries({ server: [row], local: [] }).entries).toEqual([row]);
    });

    it('shows the recorded entry once the server closed the same period', () => {
        const recorded = server(
            10,
            501,
            '2026-10-22T09:00:00.000Z',
            '2026-10-22T09:05:00.000Z',
            290
        );

        const { entries } = mergeTimelineEntries({
            server: [recorded],
            local: [
                local(
                    -1,
                    SESSION_A,
                    501,
                    '2026-10-22T09:00:00.000Z',
                    '2026-10-22T09:05:00.000Z',
                    300
                )
            ]
        });

        expect(entries).toEqual([recorded]);
    });

    it('keeps the local end when the server still has the period open', () => {
        const { entries } = mergeTimelineEntries({
            server: [server(10, 501, '2026-10-22T09:00:00.000Z', null, 120)],
            local: [
                local(
                    -1,
                    SESSION_A,
                    501,
                    '2026-10-22T09:00:00.000Z',
                    '2026-10-22T09:05:00.000Z',
                    300
                )
            ]
        });

        expect(entries).toEqual([
            {
                ...local(
                    -1,
                    SESSION_A,
                    501,
                    '2026-10-22T09:00:00.000Z',
                    '2026-10-22T09:05:00.000Z',
                    300
                ),
                id: 10,
                project: { id: 12, name: 'Mobile App' }
            }
        ]);
    });

    it.each([
        ['open', null],
        ['closed', '2026-10-22T09:31:00.000Z']
    ])('keeps the live period running when the server has it %s', (_label, endedAt) => {
        const { entries } = mergeTimelineEntries({
            server: [server(11, 502, '2026-10-22T09:30:00.000Z', endedAt, 60)],
            local: [local(-1, SESSION_B, 502, '2026-10-22T09:30:00.000Z', null, 0)]
        });

        expect(entries).toEqual([
            {
                ...local(-1, SESSION_B, 502, '2026-10-22T09:30:00.000Z', null, 0),
                id: 11,
                project: { id: 12, name: 'Mobile App' }
            }
        ]);
    });

    it('matches on task and start instant, not on the start text', () => {
        const { entries } = mergeTimelineEntries({
            server: [
                server(10, 501, '2026-10-22T06:00:00-03:00', '2026-10-22T06:05:00-03:00', 300)
            ],
            local: [
                local(
                    -1,
                    SESSION_A,
                    501,
                    '2026-10-22T09:00:00.000Z',
                    '2026-10-22T09:05:00.000Z',
                    300
                )
            ]
        });

        expect(entries.map((entry) => entry.id)).toEqual([10]);
    });

    it('does not match a period of another task starting at the same instant', () => {
        const { entries } = mergeTimelineEntries({
            server: [server(10, 777, '2026-10-22T09:00:00.000Z', '2026-10-22T09:05:00.000Z', 300)],
            local: [
                local(
                    -1,
                    SESSION_A,
                    501,
                    '2026-10-22T09:00:00.000Z',
                    '2026-10-22T09:05:00.000Z',
                    300
                )
            ]
        });

        expect(entries.map((entry) => entry.id).sort()).toEqual([-1, 10]);
    });

    it('closes a stale open server entry at the start of the next row', () => {
        const { entries } = mergeTimelineEntries({
            server: [server(10, 501, '2026-10-22T09:00:00.000Z', null, 60)],
            local: [local(-1, SESSION_B, 502, '2026-10-22T09:30:00.000Z', null, 0)]
        });

        expect(entries[0]).toEqual({
            ...server(10, 501, '2026-10-22T09:00:00.000Z', '2026-10-22T09:30:00.000Z', 1800)
        });
        expect(entries[1].endedAt).toBeNull();
    });

    it('closes a stale open server entry after its tracked seconds when it is the last row', () => {
        const { entries } = mergeTimelineEntries({
            server: [server(10, 501, '2026-10-22T09:00:00.000Z', null, 90)],
            local: []
        });

        expect(entries).toEqual([
            server(10, 501, '2026-10-22T09:00:00.000Z', '2026-10-22T09:01:30.000Z', 90)
        ]);
    });

    it('sorts the merged rows by start instant', () => {
        const { entries } = mergeTimelineEntries({
            server: [
                server(12, 503, '2026-10-22T11:00:00.000Z', '2026-10-22T11:10:00.000Z', 600),
                server(10, 501, '2026-10-22T08:00:00.000Z', '2026-10-22T08:10:00.000Z', 600)
            ],
            local: [
                local(
                    -1,
                    SESSION_A,
                    502,
                    '2026-10-22T09:00:00.000Z',
                    '2026-10-22T09:05:00.000Z',
                    300
                )
            ]
        });

        expect(entries.map((entry) => entry.id)).toEqual([10, -1, 12]);
    });

    it('reproduces the switch from A to B while the server still has A open', () => {
        const { entries } = mergeTimelineEntries({
            server: [server(10, 501, '2026-10-22T09:00:00.000Z', null, 30)],
            local: localTimelineEntries({
                closed: [
                    session(SESSION_A, 501, [
                        {
                            startedAt: '2026-10-22T09:00:00.000Z',
                            endedAt: '2026-10-22T09:20:00.000Z'
                        }
                    ])
                ],
                live: session(SESSION_B, 502, [
                    { startedAt: '2026-10-22T09:20:00.000Z', endedAt: null }
                ])
            })
        });

        expect(entries).toEqual([
            {
                ...local(
                    -1,
                    SESSION_A,
                    501,
                    '2026-10-22T09:00:00.000Z',
                    '2026-10-22T09:20:00.000Z',
                    1200
                ),
                id: 10,
                project: { id: 12, name: 'Mobile App' }
            },
            local(-2, SESSION_B, 502, '2026-10-22T09:20:00.000Z', null, 0)
        ]);
    });

    describe('recorded sessions (DTT-211)', () => {
        it('reports a session once the server closed every one of its periods', () => {
            const { recordedSessionIds } = mergeTimelineEntries({
                server: [
                    server(10, 501, '2026-10-22T09:00:00.000Z', '2026-10-22T09:05:00.000Z', 300),
                    server(11, 501, '2026-10-22T09:10:00.000Z', '2026-10-22T09:15:00.000Z', 300)
                ],
                local: localTimelineEntries({
                    closed: [
                        session(SESSION_A, 501, [
                            {
                                startedAt: '2026-10-22T09:00:00.000Z',
                                endedAt: '2026-10-22T09:05:00.000Z'
                            },
                            {
                                startedAt: '2026-10-22T09:10:00.000Z',
                                endedAt: '2026-10-22T09:15:00.000Z'
                            }
                        ])
                    ],
                    live: null
                })
            });

            expect(recordedSessionIds).toEqual([SESSION_A]);
        });

        it.each([
            ['a period is missing on the server', []],
            [
                'the server still has a period open',
                [server(11, 501, '2026-10-22T09:10:00.000Z', null, 60)]
            ]
        ])('does not report a session while %s', (_label, extra) => {
            const { recordedSessionIds } = mergeTimelineEntries({
                server: [
                    server(10, 501, '2026-10-22T09:00:00.000Z', '2026-10-22T09:05:00.000Z', 300),
                    ...extra
                ],
                local: localTimelineEntries({
                    closed: [
                        session(SESSION_A, 501, [
                            {
                                startedAt: '2026-10-22T09:00:00.000Z',
                                endedAt: '2026-10-22T09:05:00.000Z'
                            },
                            {
                                startedAt: '2026-10-22T09:10:00.000Z',
                                endedAt: '2026-10-22T09:15:00.000Z'
                            }
                        ])
                    ],
                    live: null
                })
            });

            expect(recordedSessionIds).toEqual([]);
        });

        it('shows the recorded duration over the local one', () => {
            const { entries } = mergeTimelineEntries({
                server: [
                    server(10, 501, '2026-10-22T09:00:00.000Z', '2026-10-22T09:04:00.000Z', 240)
                ],
                local: [
                    local(
                        -1,
                        SESSION_A,
                        501,
                        '2026-10-22T09:00:00.000Z',
                        '2026-10-22T09:05:00.000Z',
                        300
                    )
                ]
            });

            expect(entries.map((entry) => entry.trackedSeconds)).toEqual([240]);
        });
    });
});
