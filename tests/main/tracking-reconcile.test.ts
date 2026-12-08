import { describe, expect, it } from 'vitest';
import type { TimelineEntry } from '@/contracts/time-entries';
import {
    findPeriodAdjustments,
    findRemovedPeriods,
    matchPeriodEntries
} from '@/main/services/tracking/reconcile';
import type { AcceptedPeriod, RunningPeriod } from '@/main/types/models';

const WINDOW = { from: '2026-10-02T03:00:00.000Z', to: '2026-10-03T03:00:00.000Z' };

const FIRST = '2026-10-02T13:53:51.218Z';
const SECOND = '2026-10-02T13:56:09.020Z';
const THIRD = '2026-10-02T13:56:56.593Z';

function period(startedAt: string, timeEntryId: number, closed = true): AcceptedPeriod {
    return {
        startedAt,
        endedAt: closed ? new Date(Date.parse(startedAt) + 60_000).toISOString() : null,
        timeEntryId
    };
}

function entry(id: number, startedAt = '2026-10-02T13:00:00.000Z'): TimelineEntry {
    return {
        id,
        startedAt,
        endedAt: null,
        trackedSeconds: 60,
        project: { id: 2, name: 'Mobile App' },
        task: { id: 501, title: 'Offline sync' }
    };
}

describe('findRemovedPeriods', () => {
    it('returns the period whose time entry no longer exists', () => {
        const removed = findRemovedPeriods({
            eligible: [period(FIRST, 1), period(SECOND, 2), period(THIRD, 3)],
            entries: [entry(1), entry(3)],
            window: WINDOW
        });

        expect(removed.map((item) => item.startedAt)).toEqual([SECOND]);
    });

    it('keeps every period whose time entry still exists', () => {
        const removed = findRemovedPeriods({
            eligible: [period(FIRST, 1), period(SECOND, 2)],
            entries: [entry(1), entry(2)],
            window: WINDOW
        });

        expect(removed).toEqual([]);
    });

    it('matches by entry id, not by time, so an entry with an edited start is still found', () => {
        const removed = findRemovedPeriods({
            eligible: [period(FIRST, 1)],
            entries: [entry(1, '2026-10-02T09:00:00.000Z')],
            window: WINDOW
        });

        expect(removed).toEqual([]);
    });

    it('does not take another entry for the deleted one just because it starts at the same time', () => {
        const removed = findRemovedPeriods({
            eligible: [period(FIRST, 1)],
            entries: [entry(99, FIRST)],
            window: WINDOW
        });

        expect(removed.map((item) => item.timeEntryId)).toEqual([1]);
    });

    it('returns every eligible period when the backend has no entries left', () => {
        const removed = findRemovedPeriods({
            eligible: [period(FIRST, 1), period(SECOND, 2)],
            entries: [],
            window: WINDOW
        });

        expect(removed).toHaveLength(2);
    });

    it('never returns a period that is still open', () => {
        const removed = findRemovedPeriods({
            eligible: [period(FIRST, 1, false)],
            entries: [],
            window: WINDOW
        });

        expect(removed).toEqual([]);
    });

    it.each([
        ['before the window', '2026-10-02T02:59:59.999Z'],
        ['at the end of the window', '2026-10-03T03:00:00.000Z'],
        ['after the window', '2026-10-04T10:00:00.000Z']
    ])('never returns a period that starts %s', (_name, startedAt) => {
        const removed = findRemovedPeriods({
            eligible: [period(startedAt, 1)],
            entries: [],
            window: WINDOW
        });

        expect(removed).toEqual([]);
    });

    it('treats a period that starts exactly at the start of the window as inside it', () => {
        const removed = findRemovedPeriods({
            eligible: [period(WINDOW.from, 1)],
            entries: [],
            window: WINDOW
        });

        expect(removed).toHaveLength(1);
    });

    it('does not mutate its input', () => {
        const eligible = [period(FIRST, 1), period(SECOND, 2)];
        const entries = [entry(1)];

        findRemovedPeriods({ eligible, entries, window: WINDOW });

        expect(eligible).toHaveLength(2);
        expect(entries).toHaveLength(1);
    });
});

describe('findPeriodAdjustments', () => {
    const A = { startedAt: '2026-10-02T13:53:51.218Z', endedAt: '2026-10-02T13:55:49.376Z' };
    const B = { startedAt: '2026-10-02T13:56:09.020Z', endedAt: '2026-10-02T13:56:17.180Z' };
    const C = { startedAt: '2026-10-02T13:56:56.593Z', endedAt: '2026-10-02T13:56:58.737Z' };
    const PERIODS: RunningPeriod[] = [A, B, C];
    const ACCEPTED: AcceptedPeriod[] = [
        { ...A, timeEntryId: 1 },
        { ...B, timeEntryId: 2 },
        { ...C, timeEntryId: 3 }
    ];

    function withSeconds(id: number, trackedSeconds: number): TimelineEntry {
        return { ...entry(id), trackedSeconds };
    }

    it('finds no adjustment when the backend seconds are what the periods imply', () => {
        const adjustments = findPeriodAdjustments({
            periods: PERIODS,
            accepted: ACCEPTED,
            entries: [withSeconds(1, 118), withSeconds(2, 8), withSeconds(3, 2)]
        });

        expect(adjustments.size).toBe(0);
    });

    it('reports the seconds a deleted screenshot took off an entry', () => {
        const adjustments = findPeriodAdjustments({
            periods: PERIODS,
            accepted: ACCEPTED,
            entries: [withSeconds(1, 88), withSeconds(2, 8), withSeconds(3, 2)]
        });

        expect(adjustments).toEqual(new Map([[A.startedAt, 30_000]]));
    });

    it('reports a negative adjustment when the backend counts more than the period', () => {
        const adjustments = findPeriodAdjustments({
            periods: PERIODS,
            accepted: ACCEPTED,
            entries: [withSeconds(1, 150), withSeconds(2, 8), withSeconds(3, 2)]
        });

        expect(adjustments).toEqual(new Map([[A.startedAt, -32_000]]));
    });

    it('reports an entry that was zeroed', () => {
        const adjustments = findPeriodAdjustments({
            periods: PERIODS,
            accepted: ACCEPTED,
            entries: [withSeconds(1, 118), withSeconds(2, 0), withSeconds(3, 2)]
        });

        expect(adjustments).toEqual(new Map([[B.startedAt, 8_000]]));
    });

    it('rounds the way the backend does, so sub-second periods do not look adjusted', () => {
        const half = [
            { startedAt: '2026-10-02T13:00:00.000Z', endedAt: '2026-10-02T13:00:00.500Z' },
            { startedAt: '2026-10-02T13:00:10.000Z', endedAt: '2026-10-02T13:00:10.500Z' }
        ];

        const adjustments = findPeriodAdjustments({
            periods: half,
            accepted: [
                { ...half[0], timeEntryId: 1 },
                { ...half[1], timeEntryId: 2 }
            ],
            entries: [withSeconds(1, 1), withSeconds(2, 0)]
        });

        expect(adjustments.size).toBe(0);
    });

    it('skips a period whose entry is not in the list', () => {
        const adjustments = findPeriodAdjustments({
            periods: PERIODS,
            accepted: ACCEPTED,
            entries: [withSeconds(1, 88)]
        });

        expect(adjustments).toEqual(new Map([[A.startedAt, 30_000]]));
    });

    it('does not count the open period or periods that were not acknowledged', () => {
        const open: RunningPeriod = { startedAt: '2026-10-02T14:10:00.000Z', endedAt: null };

        const adjustments = findPeriodAdjustments({
            periods: [A, open],
            accepted: [{ ...A, timeEntryId: 1 }],
            entries: [withSeconds(1, 118), withSeconds(9, 999)]
        });

        expect(adjustments.size).toBe(0);
    });
});

describe('matchPeriodEntries', () => {
    function closed(startedAt: string): RunningPeriod {
        return { startedAt, endedAt: new Date(Date.parse(startedAt) + 60_000).toISOString() };
    }

    it('pairs each closed period with the entry that starts at the same instant', () => {
        const matches = matchPeriodEntries({
            periods: [closed(FIRST), closed(SECOND)],
            entries: [entry(11, FIRST), entry(12, SECOND)],
            taskId: 501
        });

        expect(matches).toEqual([
            { startedAt: FIRST, timeEntryId: 11 },
            { startedAt: SECOND, timeEntryId: 12 }
        ]);
    });

    it('compares instants, not their spelling', () => {
        const matches = matchPeriodEntries({
            periods: [closed('2026-10-02T13:53:51.000Z')],
            entries: [entry(11, '2026-10-02T13:53:51Z')],
            taskId: 501
        });

        expect(matches).toEqual([{ startedAt: '2026-10-02T13:53:51.000Z', timeEntryId: 11 }]);
    });

    it('skips a period the backend has not recorded yet', () => {
        const matches = matchPeriodEntries({
            periods: [closed(FIRST), closed(SECOND)],
            entries: [entry(11, FIRST)],
            taskId: 501
        });

        expect(matches).toEqual([{ startedAt: FIRST, timeEntryId: 11 }]);
    });

    it('never pairs the period that is still open', () => {
        const matches = matchPeriodEntries({
            periods: [{ startedAt: FIRST, endedAt: null }],
            entries: [entry(11, FIRST)],
            taskId: 501
        });

        expect(matches).toEqual([]);
    });

    it('ignores an entry of another task that starts at the same instant', () => {
        const matches = matchPeriodEntries({
            periods: [closed(FIRST)],
            entries: [{ ...entry(11, FIRST), task: { id: 999, title: 'Other' } }],
            taskId: 501
        });

        expect(matches).toEqual([]);
    });

    it('ignores an entry without a task', () => {
        const matches = matchPeriodEntries({
            periods: [closed(FIRST)],
            entries: [{ ...entry(11, FIRST), task: null }],
            taskId: 501
        });

        expect(matches).toEqual([]);
    });

    it('returns nothing when there are no entries', () => {
        expect(matchPeriodEntries({ periods: [closed(FIRST)], entries: [], taskId: 501 })).toEqual(
            []
        );
    });
});
