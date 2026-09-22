import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const USER_DATA_DIR = '/tmp/dtt-app-test';
const RECENT_TASKS_PATH = join(USER_DATA_DIR, 'recent-tasks.json');

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(USER_DATA_DIR) }
}));

describe('recent-tracked-tasks service', () => {
    beforeEach(() => {
        mkdirSync(USER_DATA_DIR, { recursive: true });
        rmSync(RECENT_TASKS_PATH, { force: true });
        vi.resetModules();
        vi.setSystemTime(new Date('2026-09-22T10:00:00.000Z'));
    });

    afterEach(() => {
        rmSync(RECENT_TASKS_PATH, { force: true });
        vi.useRealTimers();
    });

    it('reports no last-tracked time for a task that was never recorded', async () => {
        const { getLastTrackedAtByTaskId } =
            await import('../../src/main/services/recent-tracked-tasks');

        expect(getLastTrackedAtByTaskId().get(501)).toBeUndefined();
    });

    it('records the moment a task is tracked', async () => {
        vi.useFakeTimers();

        const { recordTaskTracked, getLastTrackedAtByTaskId } =
            await import('../../src/main/services/recent-tracked-tasks');

        recordTaskTracked(501);

        expect(getLastTrackedAtByTaskId().get(501)).toBe('2026-09-22T10:00:00.000Z');
    });

    it('moves a task already recorded to the front instead of duplicating it', async () => {
        vi.useFakeTimers();

        const { recordTaskTracked, getLastTrackedAtByTaskId } =
            await import('../../src/main/services/recent-tracked-tasks');

        recordTaskTracked(501);
        vi.setSystemTime(new Date('2026-09-22T11:00:00.000Z'));
        recordTaskTracked(502);
        vi.setSystemTime(new Date('2026-09-22T12:00:00.000Z'));
        recordTaskTracked(501);

        const map = getLastTrackedAtByTaskId();

        expect(map.get(501)).toBe('2026-09-22T12:00:00.000Z');
        expect(map.get(502)).toBe('2026-09-22T11:00:00.000Z');
        expect(map.size).toBe(2);
    });

    it('evicts the oldest record once the cap is exceeded', async () => {
        vi.useFakeTimers();

        const { recordTaskTracked, getLastTrackedAtByTaskId } =
            await import('../../src/main/services/recent-tracked-tasks');

        for (let taskId = 1; taskId <= 21; taskId += 1) {
            vi.setSystemTime(new Date(2026, 8, 22, 0, taskId));
            recordTaskTracked(taskId);
        }

        const map = getLastTrackedAtByTaskId();

        expect(map.has(1)).toBe(false);
        expect(map.has(21)).toBe(true);
        expect(map.size).toBe(20);
    });

    it('fails soft to an empty map when the file is missing', async () => {
        const { getLastTrackedAtByTaskId } =
            await import('../../src/main/services/recent-tracked-tasks');

        expect(getLastTrackedAtByTaskId().size).toBe(0);
    });

    it('fails soft to an empty map when the file holds corrupt JSON', async () => {
        writeFileSync(RECENT_TASKS_PATH, 'not json');

        const { getLastTrackedAtByTaskId } =
            await import('../../src/main/services/recent-tracked-tasks');

        expect(getLastTrackedAtByTaskId().size).toBe(0);
    });

    it('drops malformed entries instead of forwarding them', async () => {
        writeFileSync(
            RECENT_TASKS_PATH,
            JSON.stringify([
                { taskId: 501, lastTrackedAt: '2026-09-22T10:00:00.000Z' },
                { taskId: 0, lastTrackedAt: '2026-09-22T10:00:00.000Z' },
                { taskId: 502, lastTrackedAt: 42 },
                { taskId: -1, lastTrackedAt: '2026-09-22T10:00:00.000Z' },
                'not-an-object'
            ])
        );

        const { getLastTrackedAtByTaskId } =
            await import('../../src/main/services/recent-tracked-tasks');

        const map = getLastTrackedAtByTaskId();

        expect(map.size).toBe(1);
        expect(map.get(501)).toBe('2026-09-22T10:00:00.000Z');
    });
});
