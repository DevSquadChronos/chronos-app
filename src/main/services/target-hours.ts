import { z } from 'zod';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import type { TasksError } from '@/contracts/organizations';
import type { DailyGoal } from '@/contracts/target-hours';
import type { Outcome } from '@/main/types/global';
import { api, organizationPath } from './api';
import { httpErrorCode } from './workspace';

function isKnownTimezone(timezone: string): boolean {
    try {
        new Intl.DateTimeFormat('en-CA', { timeZone: timezone });

        return true;
    } catch {
        return false;
    }
}

const dailyGoalEnvelopeSchema = z.object({
    dailyGoal: z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        timezone: z.string().min(1).refine(isKnownTimezone),
        goalSecondsNumerator: z.number().int().positive(),
        goalSecondsDenominator: z.number().int().positive(),
        displayMinutes: z.number().int().min(0)
    })
});

export async function readDailyGoal(
    token: string,
    organizationSlug: string
): Promise<Outcome<DailyGoal, TasksError>> {
    const result = await api.get<unknown>(
        organizationPath(organizationSlug, '/target-hours/daily-goal'),
        { token }
    );

    switch (result.kind) {
        case 'success': {
            const parsed = dailyGoalEnvelopeSchema.safeParse(result.data);

            if (!parsed.success) {
                console.error('[target-hours] invalid daily goal payload');

                return { ok: false, error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR } };
            }

            return { ok: true, value: parsed.data.dailyGoal };
        }
        case 'network-error':
            return { ok: false, error: { code: TASKS_ERROR_CODE.NETWORK_ERROR } };
        case 'http-error':
            return { ok: false, error: { code: httpErrorCode(result.status) } };
    }
}
