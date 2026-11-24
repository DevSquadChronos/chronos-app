import { z } from 'zod';
import { TIMEZONE_ERROR_CODE } from '@/contracts/timezone';
import type { TimezoneError, TimezoneErrorCode, TimezoneState } from '@/contracts/timezone';
import { isValidTimeZone } from '@/helpers/timezone';
import { HTTP_STATUS } from '@/main/constants/http-status';
import type { Outcome } from '@/main/types/global';
import { api, organizationPath, toOutcome } from './api';

const timezoneSchema = z.string().refine(isValidTimeZone);

const timezoneStateSchema = z.object({
    custom: timezoneSchema.nullable(),
    organization: timezoneSchema,
    effective: timezoneSchema
});

const HTTP_ERROR_CODES: Record<number, TimezoneErrorCode> = {
    [HTTP_STATUS.UNAUTHORIZED]: TIMEZONE_ERROR_CODE.SESSION_EXPIRED,
    [HTTP_STATUS.FORBIDDEN]: TIMEZONE_ERROR_CODE.FORBIDDEN,
    [HTTP_STATUS.NOT_FOUND]: TIMEZONE_ERROR_CODE.NOT_FOUND,
    [HTTP_STATUS.UNPROCESSABLE_ENTITY]: TIMEZONE_ERROR_CODE.INVALID_TIMEZONE,
    [HTTP_STATUS.TOO_MANY_REQUESTS]: TIMEZONE_ERROR_CODE.RATE_LIMITED
};

function httpErrorCode(status: number): TimezoneErrorCode {
    return HTTP_ERROR_CODES[status] ?? TIMEZONE_ERROR_CODE.UNKNOWN_ERROR;
}

function toState(
    outcome: Outcome<z.ZodSafeParseResult<TimezoneState>, TimezoneError>
): Outcome<TimezoneState, TimezoneError> {
    if (!outcome.ok) {
        return outcome;
    }

    if (!outcome.value.success) {
        console.error('[timezone] invalid timezone payload');

        return { ok: false, error: { code: TIMEZONE_ERROR_CODE.UNKNOWN_ERROR } };
    }

    return { ok: true, value: outcome.value.data };
}

const mapping = {
    value: (data: unknown) => timezoneStateSchema.safeParse(data),
    networkError: TIMEZONE_ERROR_CODE.NETWORK_ERROR,
    httpError: httpErrorCode
};

export async function readTimezoneState(
    token: string,
    organizationSlug: string
): Promise<Outcome<TimezoneState, TimezoneError>> {
    const result = await api.get<unknown>(organizationPath(organizationSlug, '/timezone'), {
        token
    });

    return toState(toOutcome(result, mapping));
}

export async function saveTimezone(
    token: string,
    organizationSlug: string,
    timezone: string | null
): Promise<Outcome<TimezoneState, TimezoneError>> {
    const result = await api.put<unknown>(organizationPath(organizationSlug, '/timezone'), {
        token,
        body: { timezone }
    });

    return toState(toOutcome(result, mapping));
}
