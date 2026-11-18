import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Timebox } from '@/contracts/timebox';

const calls: string[] = [];

vi.mock('electron', () => ({}));
vi.mock('@/main/services/timebox/cache', () => ({
    clearTimeboxCache: vi.fn(),
    patchCachedTimebox: () => calls.push('patch')
}));
vi.mock('@/main/services/timebox/monitor', () => ({
    forgetFiredForTask: () => calls.push('forget'),
    reevaluate: () => calls.push('reevaluate'),
    stopTimeboxMonitor: vi.fn()
}));
vi.mock('@/main/services/timebox/shown-store', () => ({
    clearForTask: () => calls.push('clear'),
    deleteStore: vi.fn()
}));

const timebox: Timebox = {
    taskId: 42,
    limitSeconds: 7_200,
    counts: 'today',
    onLimit: 'notify',
    warnBeforeLimit: true,
    warningSent: false,
    limitSent: false
};

describe('timebox changed listener (DTT-260)', () => {
    beforeEach(() => {
        vi.resetModules();
        calls.length = 0;
    });

    it('runs after a saved timebox is applied and re-evaluated', async () => {
        const timeboxes = await import('@/main/services/timebox');
        timeboxes.setTimeboxChangedListener(() => calls.push('changed'));

        timeboxes.applySavedTimebox('atlas', timebox);

        expect(calls).toEqual(['patch', 'clear', 'forget', 'reevaluate', 'changed']);
    });

    it('runs after a removed timebox is applied and re-evaluated', async () => {
        const timeboxes = await import('@/main/services/timebox');
        timeboxes.setTimeboxChangedListener(() => calls.push('changed'));

        timeboxes.applyRemovedTimebox('atlas', 42);

        expect(calls).toEqual(['patch', 'clear', 'forget', 'reevaluate', 'changed']);
    });

    it('stops running once cleared', async () => {
        const timeboxes = await import('@/main/services/timebox');
        timeboxes.setTimeboxChangedListener(() => calls.push('changed'));
        timeboxes.setTimeboxChangedListener(null);

        timeboxes.applySavedTimebox('atlas', timebox);
        timeboxes.applyRemovedTimebox('atlas', 42);

        expect(calls).not.toContain('changed');
    });
});
