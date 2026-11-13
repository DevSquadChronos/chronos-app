import { z } from 'zod';
import { TASKS_ERROR_CODE, type TasksError } from '@/contracts/organizations';
import type { TimeSummary } from '@/contracts/time-summary';
import type { Outcome } from '@/main/types/global';
import { TIME_SUMMARY_PERIOD, buildPeriodWindows } from '@/helpers/periods';
import { api, organizationPath, toOutcome } from './api';
import { httpErrorCode } from './workspace';
import { TrustedDate } from '@/main/services/clock';

const secondsSchema = z.number().int().min(0).catch(0);

const summaryEnvelopeSchema = z
    .object({ summary: z.record(z.string(), z.unknown()).catch({}) })
    .catch({ summary: {} });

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

export async function readTimeSummary(
    token: string,
    organizationSlug: string
): Promise<Outcome<TimeSummary, TasksError>> {
    const result = await api.get<unknown>(
        `${organizationPath(organizationSlug, '/time-summary')}?${summaryQuery()}`,
        { token }
    );

    return toOutcome(result, {
        value: toSummary,
        networkError: TASKS_ERROR_CODE.NETWORK_ERROR,
        httpError: httpErrorCode
    });
}
