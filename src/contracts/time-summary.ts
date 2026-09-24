import type { TasksError } from './organizations';

export interface TimeSummary {
    todaySeconds: number;
    weekSeconds: number;
    previousWeekSeconds: number;
    monthSeconds: number;
    previousMonthSeconds: number;
}

export type GetTimeSummaryResult =
    { ok: true; summary: TimeSummary } | { ok: false; error: TasksError };
