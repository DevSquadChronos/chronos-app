import type { TasksError } from './organizations';

export interface DailyGoal {
    date: string;
    timezone: string;
    goalSecondsNumerator: number;
    goalSecondsDenominator: number;
    displayMinutes: number;
}

export type GetDailyGoalResult = { ok: true; goal: DailyGoal } | { ok: false; error: TasksError };
