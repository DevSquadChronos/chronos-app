import { beforeEach, describe, expect, it } from 'vitest';
import {
    clearTimeboxCache,
    getCachedTimebox,
    isFreshForToday,
    patchCachedTimebox,
    replaceTimeboxes
} from '@/main/services/timebox/cache';
import type { WorkspaceTask } from '@/contracts/organizations';
import type { Timebox } from '@/contracts/timebox';

function timebox(taskId: number, overrides: Partial<Timebox> = {}): Timebox {
    return {
        taskId,
        limitSeconds: 3600,
        counts: 'today',
        onLimit: 'notify',
        warnBeforeLimit: true,
        warningSent: false,
        limitSent: false,
        ...overrides
    };
}

function task(id: number, box: Timebox | null): WorkspaceTask {
    return {
        id,
        title: `Task ${id}`,
        project: { id: 1, name: 'Website' },
        trackedSecondsToday: 600,
        trackedSecondsAllTime: 6000,
        lastTrackedAt: null,
        requestedBy: null,
        pinnedToday: false,
        timebox: box
    };
}

describe('timebox cache', () => {
    beforeEach(() => clearTimeboxCache());

    it('keeps only tasks with a timebox, with their tracked totals and the fetch day', () => {
        replaceTimeboxes('atlas', [task(1, timebox(1)), task(2, null)], '2026-10-27');

        expect(getCachedTimebox('atlas', 1)).toEqual({
            organizationSlug: 'atlas',
            taskId: 1,
            taskTitle: 'Task 1',
            timebox: timebox(1),
            trackedSecondsToday: 600,
            trackedSecondsAllTime: 6000,
            fetchedDay: '2026-10-27'
        });
        expect(getCachedTimebox('atlas', 2)).toBeNull();
    });

    it('replaces one organization without touching another', () => {
        replaceTimeboxes('atlas', [task(1, timebox(1))], '2026-10-27');
        replaceTimeboxes('orbit', [task(9, timebox(9))], '2026-10-27');
        replaceTimeboxes('atlas', [], '2026-10-27');

        expect(getCachedTimebox('atlas', 1)).toBeNull();
        expect(getCachedTimebox('orbit', 9)).not.toBeNull();
    });

    it('patches the timebox of a known task and keeps its totals', () => {
        replaceTimeboxes('atlas', [task(1, timebox(1)), task(2, null)], '2026-10-27');

        patchCachedTimebox('atlas', 1, timebox(1, { limitSeconds: 7200 }));
        patchCachedTimebox('atlas', 2, timebox(2));

        expect(getCachedTimebox('atlas', 1)).toMatchObject({
            trackedSecondsToday: 600,
            timebox: { limitSeconds: 7200 }
        });
        expect(getCachedTimebox('atlas', 2)).toMatchObject({ taskTitle: 'Task 2' });
    });

    it('ignores a patch for a task the list never returned', () => {
        patchCachedTimebox('atlas', 1, timebox(1));

        expect(getCachedTimebox('atlas', 1)).toBeNull();
    });

    it('removes a timebox with a null patch and clears everything', () => {
        replaceTimeboxes('atlas', [task(1, timebox(1)), task(2, timebox(2))], '2026-10-27');

        patchCachedTimebox('atlas', 1, null);
        expect(getCachedTimebox('atlas', 1)).toBeNull();
        expect(getCachedTimebox('atlas', 2)).not.toBeNull();

        clearTimeboxCache();
        expect(getCachedTimebox('atlas', 2)).toBeNull();
    });

    it('tells whether an entry was fetched today', () => {
        replaceTimeboxes('atlas', [task(1, timebox(1))], '2026-10-27');
        const entry = getCachedTimebox('atlas', 1)!;

        expect(isFreshForToday(entry, '2026-10-27')).toBe(true);
        expect(isFreshForToday(entry, '2026-10-28')).toBe(false);
    });
});
