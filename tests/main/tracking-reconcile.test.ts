import { describe, expect, it } from 'vitest';
import { findRemovedPeriods } from '@/main/services/tracking/reconcile';
import type { TimelineEntry } from '@/contracts/time-entries';
import type { AcceptedPeriod } from '@/main/types/models';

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
