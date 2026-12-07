import { z } from 'zod';
import type { PeriodActivity, TimeActivity } from '@/contracts/cli';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import type { TasksError } from '@/contracts/organizations';
import type { TimeSummary } from '@/contracts/time-summary';
import { TIME_SUMMARY_PERIOD, buildPeriodWindows } from '@/helpers/periods';
import { TrustedDate } from '@/main/services/clock';
import type { Outcome } from '@/main/types/global';
import { api, organizationPath, toOutcome } from './api';
import { httpErrorCode } from './workspace';

const secondsSchema = z.number().int().min(0).catch(0);

const summaryEnvelopeSchema = z
    .object({ summary: z.record(z.string(), z.unknown()).catch({}) })
    .catch({ summary: {} });

const periodActivitySchema = z
    .object({
        tracked_seconds: secondsSchema,
        idle_seconds: secondsSchema,
        manual_seconds: secondsSchema
    })
    .catch({ tracked_seconds: 0, idle_seconds: 0, manual_seconds: 0 });

const activityEnvelopeSchema = z
    .object({ activity: z.record(z.string(), z.unknown()).catch({}) })
    .catch({ activity: {} });

function summaryQuery(): string {
    const params = new URLSearchParams();

    Object.entries(buildPeriodWindows(new TrustedDate())).forEach(([key, window], index) => {
        params.set(`periods[${index}][key]`, key);
        params.set(`periods[${index}][from]`, window.from);
        params.set(`periods[${index}][to]`, window.to);
    });

    return params.toString();
}

function toSummary(data: unknown): TimeSummary {
    const { summary } = summaryEnvelopeSchema.parse(data);
    const seconds = (key: string): number => secondsSchema.parse(summary[key]);

    return {
        todaySeconds: seconds(TIME_SUMMARY_PERIOD.TODAY),
        weekSeconds: seconds(TIME_SUMMARY_PERIOD.WEEK),
        previousWeekSeconds: seconds(TIME_SUMMARY_PERIOD.PREVIOUS_WEEK),
        monthSeconds: seconds(TIME_SUMMARY_PERIOD.MONTH),
        previousMonthSeconds: seconds(TIME_SUMMARY_PERIOD.PREVIOUS_MONTH)
    };
}

function toActivity(data: unknown): TimeActivity {
    const { activity } = activityEnvelopeSchema.parse(data);
    const period = (key: string): PeriodActivity => {
        const parsed = periodActivitySchema.parse(activity[key]);

        return {
            trackedSeconds: parsed.tracked_seconds,
            idleSeconds: parsed.idle_seconds,
            manualSeconds: parsed.manual_seconds
        };
    };

    return {
        today: period(TIME_SUMMARY_PERIOD.TODAY),
        week: period(TIME_SUMMARY_PERIOD.WEEK),
        month: period(TIME_SUMMARY_PERIOD.MONTH)
    };
}

export async function readTimeReport(
    token: string,
    organizationSlug: string,
    timeoutMs?: number
): Promise<Outcome<{ summary: TimeSummary; activity: TimeActivity }, TasksError>> {
    const result = await api.get<unknown>(
        `${organizationPath(organizationSlug, '/time-summary')}?${summaryQuery()}&with_activity=1`,
        { token, ...(timeoutMs ? { timeoutMs } : {}) }
    );

    return toOutcome(result, {
        value: (data) => ({ summary: toSummary(data), activity: toActivity(data) }),
        networkError: TASKS_ERROR_CODE.NETWORK_ERROR,
        httpError: httpErrorCode
    });
}

export async function readTimeSummary(
    token: string,
    organizationSlug: string,
    timeoutMs?: number
): Promise<Outcome<TimeSummary, TasksError>> {
    const result = await api.get<unknown>(
        `${organizationPath(organizationSlug, '/time-summary')}?${summaryQuery()}`,
        { token, ...(timeoutMs ? { timeoutMs } : {}) }
    );

    return toOutcome(result, {
        value: toSummary,
        networkError: TASKS_ERROR_CODE.NETWORK_ERROR,
        httpError: httpErrorCode
    });
}
