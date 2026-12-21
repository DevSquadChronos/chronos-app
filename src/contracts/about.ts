import { BASE_ERROR_CODE } from './errors';
import type { BaseError } from './errors';

export const ABOUT_ERROR_CODE = {
    ...BASE_ERROR_CODE,
    FORBIDDEN: 'forbidden'
} as const;

export type AboutErrorCode = (typeof ABOUT_ERROR_CODE)[keyof typeof ABOUT_ERROR_CODE];

export type AboutError = BaseError<AboutErrorCode>;

export interface AboutInfo {
    version: string;
    year: number;
}

export type AboutOpenResult = { ok: true } | { ok: false; error: AboutError };
