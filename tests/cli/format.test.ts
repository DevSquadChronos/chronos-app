import { describe, expect, it } from 'vitest';
import { activePercent, clean, formatDuration, formatError, formatResult } from '@/cli/format';
import type { TrackingSnapshot } from '@/contracts/tracking';

const SNAPSHOT: TrackingSnapshot = {
    sessionId: 'session-1',
    organizationSlug: 'atlas-labs',
    task: { id: 42, title: 'Fix login', projectName: 'Chronos' },
    status: 'running',
    startedAt: '2026-11-10T12:00:00.000Z',
    durationMs: 60_000,
    runningSince: 1_000_000,
    syncState: 'synced',
    dailyBaselineMs: 0
};

const ZERO = { trackedSeconds: 0, idleSeconds: 0, manualSeconds: 0 };

describe('cli format', () => {
    it('formats durations in hours and minutes', () => {
        expect(formatDuration(0)).toBe('0m');
        expect(formatDuration(59 * 60)).toBe('59m');
        expect(formatDuration(3 * 3600 + 5 * 60 + 40)).toBe('3h 05m');
    });

    it('works out the active share of tracked time', () => {
        expect(activePercent(ZERO)).toBeNull();
        expect(
            activePercent({ trackedSeconds: 3600, idleSeconds: 0, manualSeconds: 3600 })
        ).toBeNull();
        expect(activePercent({ trackedSeconds: 7200, idleSeconds: 900, manualSeconds: 3600 })).toBe(
            75
        );
        expect(activePercent({ trackedSeconds: 3600, idleSeconds: 900, manualSeconds: 0 })).toBe(
            75
        );
        expect(activePercent({ trackedSeconds: 600, idleSeconds: 900, manualSeconds: 0 })).toBe(0);
    });

    it('shows the running task with its live elapsed time', () => {
        expect(
            formatResult(
                'status',
                {
                    kind: 'status',
                    status: {
                        organization: 'atlas-labs',
                        tracking: SNAPSHOT,
                        todaySeconds: 7200,
                        offline: false
                    }
                },
                1_000_000 + 30 * 60_000
            )
        ).toBe('Running: Fix login (Chronos) · 31m today\nToday: 2h 00m (atlas-labs)');
    });

    it('says when today is unknown because the app is offline', () => {
        expect(
            formatResult('status', {
                kind: 'status',
                status: {
                    organization: 'atlas-labs',
                    tracking: null,
                    todaySeconds: null,
                    offline: true
                }
            })
        ).toBe('No timer running.\nToday: unavailable, Chronos is offline (atlas-labs)');
    });

    it('says when nothing runs', () => {
        expect(
            formatResult('status', {
                kind: 'status',
                status: {
                    organization: 'atlas-labs',
                    tracking: null,
                    todaySeconds: 0,
                    offline: false
                }
            })
        ).toBe('No timer running.\nToday: 0m (atlas-labs)');
    });

    it('names the tracking action', () => {
        expect(formatResult('switch', { kind: 'tracking', tracking: SNAPSHOT })).toBe(
            'Switched to #42 Fix login (Chronos).'
        );
        expect(formatResult('stop', { kind: 'tracking', tracking: SNAPSHOT })).toBe(
            'Timer stopped.'
        );
    });

    it('prints hours with activity per period', () => {
        const output = formatResult('hours', {
            kind: 'hours',
            hours: {
                organization: 'atlas-labs',
                summary: {
                    todaySeconds: 3600,
                    weekSeconds: 7200,
                    previousWeekSeconds: 0,
                    monthSeconds: 7200,
                    previousMonthSeconds: 0
                },
                activity: {
                    today: { trackedSeconds: 3600, idleSeconds: 600, manualSeconds: 0 },
                    week: { trackedSeconds: 7200, idleSeconds: 600, manualSeconds: 1800 },
                    month: ZERO
                }
            }
        });

        expect(output).toContain('Today');
        expect(output).toContain('active 83%');
        expect(output).toContain('manual 30m');
        expect(output.split('\n')).toHaveLength(4);
    });

    it('lists entries with a day total', () => {
        const output = formatResult('entries', {
            kind: 'entries',
            entries: {
                organization: 'atlas-labs',
                date: '2026-11-10',
                timezone: 'America/Sao_Paulo',
                offline: false,
                entries: [
                    {
                        id: 4821,
                        startedAt: '2026-11-10T12:00:00.000Z',
                        endedAt: '2026-11-10T13:30:00.000Z',
                        trackedSeconds: 5400,
                        project: { id: 1, name: 'Chronos' },
                        task: { id: 42, title: 'Fix login' },
                        clientSessionId: null
                    }
                ]
            }
        });

        expect(output).toBe(
            '09:00–10:30   1h 30m  Chronos / Fix login  #4821\nTotal 1h 30m on 2026-11-10 (America/Sao_Paulo)'
        );
    });

    it('prints field errors under the flag names and task candidates', () => {
        expect(
            formatError({
                code: 'task_ambiguous',
                message: '"login" matches 2 tasks. Use the task id.',
                candidates: [{ id: 42, title: 'Fix login', projectName: 'Chronos', jiraKey: null }],
                fields: { started_at: 'Overlaps 9:00 AM – 10:00 AM (Chronos)' }
            })
        ).toBe(
            '"login" matches 2 tasks. Use the task id.\n  --from: Overlaps 9:00 AM – 10:00 AM (Chronos)\n      42  Chronos / Fix login'
        );
    });

    it('warns when the entries are offline', () => {
        expect(
            formatResult('entries', {
                kind: 'entries',
                entries: {
                    organization: 'atlas-labs',
                    date: '2026-11-10',
                    timezone: 'UTC',
                    offline: true,
                    entries: []
                }
            })
        ).toBe('Chronos is offline: showing only time not synced yet.\nNo entries on 2026-11-10.');
    });

    it('says to pick an organization when none is open', () => {
        expect(
            formatResult('status', {
                kind: 'status',
                status: { organization: null, tracking: null, todaySeconds: null, offline: false }
            })
        ).toBe('No timer running.\nToday: open Chronos and pick an organization to see it.');
    });

    it('says unavailable, not offline, when the total failed for another reason', () => {
        expect(
            formatResult('status', {
                kind: 'status',
                status: {
                    organization: 'atlas-labs',
                    tracking: null,
                    todaySeconds: null,
                    offline: false
                }
            })
        ).toBe('No timer running.\nToday: unavailable (atlas-labs)');
    });

    it('says when the timer was resumed or was already running', () => {
        expect(
            formatResult('start', { kind: 'tracking', tracking: SNAPSHOT, note: 'resumed' })
        ).toBe('Resumed #42 Fix login (Chronos).');
        expect(
            formatResult('switch', {
                kind: 'tracking',
                tracking: SNAPSHOT,
                note: 'already_tracking'
            })
        ).toBe('Already tracking #42 Fix login (Chronos).');
    });

    it('shows Jira keys in the task list', () => {
        expect(
            formatResult('tasks', {
                kind: 'tasks',
                tasks: [{ id: 44, title: 'Write docs', projectName: 'Chronos', jiraKey: 'DTT-255' }]
            })
        ).toBe('    44  DTT-255  Chronos / Write docs');
    });

    it('marks an entry that ends on the next day', () => {
        expect(
            formatResult('entry', {
                kind: 'entry',
                timezone: 'UTC',
                entry: {
                    id: 7,
                    startedAt: '2026-11-09T23:00:00.000Z',
                    endedAt: '2026-11-10T01:00:00.000Z',
                    trackedSeconds: 7200,
                    project: { id: 1, name: 'Chronos' },
                    task: { id: 42, title: 'Fix login' },
                    clientSessionId: null
                }
            })
        ).toBe('Saved: 23:00–01:00 (+1d)   2h 00m  Chronos / Fix login  #7');
    });

    it('strips terminal control codes from everything the server sends', () => {
        const evil =
            'Fix \u001b]0;PWNED\u0007\u001b[31mRED\u001b[0m\u001b]52;c;ZWNobw==\u0007\u202e';

        expect(clean(evil)).toBe('Fix ]0;PWNED[31mRED[0m]52;c;ZWNobw==');
        expect(
            formatResult('tasks', {
                kind: 'tasks',
                tasks: [{ id: 1, title: evil, projectName: evil, jiraKey: evil }]
            })
        ).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);
        expect(
            formatError({
                code: 'task_ambiguous',
                message: evil,
                fields: { ended_at: evil },
                candidates: [{ id: 1, title: evil, projectName: evil, jiraKey: null }]
            }).replace(/\n/g, '')
        ).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);
    });

    it('shows the running task total for today like the app timer, never less after a clock change', () => {
        const tracking = {
            ...SNAPSHOT,
            dailyBaselineMs: 120_000,
            durationMs: 60_000,
            runningSince: 1_000_000
        };

        expect(
            formatResult(
                'status',
                {
                    kind: 'status',
                    status: {
                        organization: 'atlas-labs',
                        tracking,
                        todaySeconds: 0,
                        offline: false
                    }
                },
                1_000_000 + 60_000
            ).split('\n')[0]
        ).toBe('Running: Fix login (Chronos) · 4m today');
        expect(
            formatResult(
                'status',
                {
                    kind: 'status',
                    status: {
                        organization: 'atlas-labs',
                        tracking,
                        todaySeconds: 0,
                        offline: false
                    }
                },
                1_000_000 - 60_000
            ).split('\n')[0]
        ).toBe('Running: Fix login (Chronos) · 3m today');
    });
});
