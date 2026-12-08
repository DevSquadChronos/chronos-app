import { describe, expect, it, vi } from 'vitest';
import type { TrayTask } from '@/contracts/tray';

vi.mock('electron', () => ({}));

const TODAY = '2026-10-13T03:00:00.000Z';

function task(id: number, projectName = 'Project 10'): TrayTask {
    return { id, title: `Task ${id}`, projectName };
}

const today = (minute: number) => `2026-10-13T10:${String(minute).padStart(2, '0')}:00.000Z`;
const before = (day: number) => `2026-10-${String(day).padStart(2, '0')}T15:00:00.000Z`;

function todayMs(entries: Record<number, number>) {
    return (taskId: number) => entries[taskId] ?? 0;
}

async function sections(
    tasks: TrayTask[],
    active: TrayTask | null,
    lastTrackedAt: Map<number, string>,
    entries: Record<number, number> = {}
) {
    const { buildTaskSections } = await import('@/main/native/tray/recent');

    return buildTaskSections(tasks, active, lastTrackedAt, todayMs(entries), TODAY);
}

describe('buildTaskSections (DTT-181)', () => {
    it('lists tasks with time today, most recently timed first, and maps the row fields', async () => {
        const result = await sections(
            [task(1), task(2), task(3, 'Website')],
            null,
            new Map([
                [1, today(5)],
                [3, today(9)]
            ]),
            { 1: 60_000, 3: 120_000 }
        );

        expect(result.today).toEqual([
            {
                id: 3,
                title: 'Task 3',
                projectName: 'Website',
                todayMs: 120_000,
                lastTrackedAt: today(9),
                active: false
            },
            {
                id: 1,
                title: 'Task 1',
                projectName: 'Project 10',
                todayMs: 60_000,
                lastTrackedAt: today(5),
                active: false
            }
        ]);
    });

    it('puts the active task first even without time today', async () => {
        const result = await sections([task(1), task(2)], task(2), new Map([[1, today(5)]]), {
            1: 60_000
        });

        expect(result.today.map((row) => [row.id, row.active])).toEqual([
            [2, true],
            [1, false]
        ]);
    });

    it('keeps the active task when it is missing from the task list', async () => {
        const result = await sections([task(1)], task(99, 'Other'), new Map());

        expect(result.today).toEqual([
            {
                id: 99,
                title: 'Task 99',
                projectName: 'Other',
                todayMs: 0,
                lastTrackedAt: null,
                active: true
            }
        ]);
    });

    it('orders today rows without local history by time today, then by id', async () => {
        const result = await sections([task(4), task(2), task(3)], null, new Map(), {
            2: 60_000,
            3: 60_000,
            4: 300_000
        });

        expect(result.today.map((row) => row.id)).toEqual([4, 2, 3]);
    });

    it('lists tasks last timed before today in recently timed, newest first, capped at 3', async () => {
        const result = await sections(
            [task(1), task(2), task(3), task(4), task(5)],
            null,
            new Map([
                [1, before(9)],
                [2, before(12)],
                [3, before(11)],
                [4, before(10)],
                [5, before(8)]
            ])
        );

        expect(result.today).toEqual([]);
        expect(result.recent.map((row) => [row.id, row.lastTrackedAt])).toEqual([
            [2, before(12)],
            [3, before(11)],
            [4, before(10)]
        ]);
    });

    it('never lists a task in both sections', async () => {
        const result = await sections(
            [task(1), task(2)],
            task(2),
            new Map([
                [1, before(12)],
                [2, before(11)]
            ]),
            { 1: 60_000 }
        );

        expect(result.today.map((row) => row.id)).toEqual([2, 1]);
        expect(result.recent).toEqual([]);
    });

    it('skips tasks never timed or timed today without time today', async () => {
        const result = await sections([task(1), task(2)], null, new Map([[2, today(1)]]));

        expect(result.today).toEqual([]);
        expect(result.recent).toEqual([]);
    });
});
