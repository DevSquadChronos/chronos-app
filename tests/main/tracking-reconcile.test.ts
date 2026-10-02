import { describe, expect, it } from 'vitest';
import { findRemovedPeriods } from '@/main/services/tracking/reconcile';
import type { TimelineEntry } from '@/contracts/time-entries';
import type { RunningPeriod } from '@/main/types/models';

const WINDOW = { from: '2026-10-02T03:00:00.000Z', to: '2026-10-03T03:00:00.000Z' };

function period(startedAt: string, endedAt: string | null = null): RunningPeriod {
    return {
        startedAt,
        endedAt: endedAt ?? new Date(Date.parse(startedAt) + 60_000).toISOString()
    };
}

function entry(startedAt: string, overrides: Partial<TimelineEntry> = {}): TimelineEntry {
    return {
        id: 1,
        startedAt,
        endedAt: new Date(Date.parse(startedAt) + 60_000).toISOString(),
        trackedSeconds: 60,
        project: { id: 2, name: 'Mobile App' },
        task: { id: 501, title: 'Offline sync' },
        ...overrides
    };
}

const FIRST = '2026-10-02T13:53:51.218Z';
const SECOND = '2026-10-02T13:56:09.020Z';
const THIRD = '2026-10-02T13:56:56.593Z';

describe('findRemovedPeriods', () => {
    it('returns a period whose entry no longer exists', () => {
        const removed = findRemovedPeriods({
            eligible: [period(FIRST), period(SECOND), period(THIRD)],
            entries: [entry(FIRST), entry(THIRD)],
            window: WINDOW
        });

        expect(removed.map((item) => item.startedAt)).toEqual([SECOND]);
    });

    it('keeps every period that still has an entry at the same start', () => {
        const removed = findRemovedPeriods({
            eligible: [period(FIRST), period(SECOND)],
            entries: [entry(FIRST), entry(SECOND)],
            window: WINDOW
        });

        expect(removed).toEqual([]);
    });

    it('keeps a period when the entry start differs by less than a second', () => {
        const removed = findRemovedPeriods({
            eligible: [period(FIRST)],
            entries: [entry('2026-10-02T13:53:51.000Z')],
            window: WINDOW
        });

        expect(removed).toEqual([]);
    });

    it('removes a period when the nearest entry is a second or more away', () => {
        const removed = findRemovedPeriods({
            eligible: [period(FIRST)],
            entries: [entry('2026-10-02T13:53:52.218Z')],
            window: WINDOW
        });

        expect(removed).toHaveLength(1);
    });

    it('counts an entry an admin moved to another task or project as present', () => {
        const removed = findRemovedPeriods({
            eligible: [period(FIRST)],
            entries: [
                entry(FIRST, {
                    task: { id: 999, title: 'Elsewhere' },
                    project: { id: 9, name: 'X' }
                })
            ],
            window: WINDOW
        });

        expect(removed).toEqual([]);
    });

    it('returns every eligible period when the backend has no entries left', () => {
        const removed = findRemovedPeriods({
            eligible: [period(FIRST), period(SECOND)],
            entries: [],
            window: WINDOW
        });

        expect(removed).toHaveLength(2);
    });

    it('never returns a period that is still open', () => {
        const removed = findRemovedPeriods({
            eligible: [{ startedAt: FIRST, endedAt: null }],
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
            eligible: [period(startedAt)],
            entries: [],
            window: WINDOW
        });

        expect(removed).toEqual([]);
    });

    it('treats a period that starts exactly at the start of the window as inside it', () => {
        const removed = findRemovedPeriods({
            eligible: [period(WINDOW.from)],
            entries: [],
            window: WINDOW
        });

        expect(removed).toHaveLength(1);
    });

    it('does not mutate its input', () => {
        const eligible = [period(FIRST), period(SECOND)];
        const entries = [entry(FIRST)];

        findRemovedPeriods({ eligible, entries, window: WINDOW });

        expect(eligible).toHaveLength(2);
        expect(entries).toHaveLength(1);
    });
});
