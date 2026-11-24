import { BASE_ERROR_CODE } from './errors';
import type { BaseError } from './errors';

export interface TimezoneState {
    custom: string | null;
    organization: string;
    effective: string;
}

export const TIMEZONE_ERROR_CODE = {
    ...BASE_ERROR_CODE,
    FORBIDDEN: 'forbidden',
    NOT_FOUND: 'not_found',
    INVALID_TIMEZONE: 'invalid_timezone',
    RATE_LIMITED: 'rate_limited'
} as const;

export type TimezoneErrorCode = (typeof TIMEZONE_ERROR_CODE)[keyof typeof TIMEZONE_ERROR_CODE];

export type TimezoneError = BaseError<TimezoneErrorCode>;

export type TimezoneResult =
    { ok: true; state: TimezoneState } | { ok: false; error: TimezoneError };
