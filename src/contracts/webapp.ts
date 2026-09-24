import { BASE_ERROR_CODE, type BaseError } from './errors';

export const WEBAPP_ERROR_CODE = {
    ...BASE_ERROR_CODE,
    FORBIDDEN: 'forbidden'
} as const;

export type WebAppErrorCode = (typeof WEBAPP_ERROR_CODE)[keyof typeof WEBAPP_ERROR_CODE];

export interface WebAppError extends BaseError<WebAppErrorCode> {}

export interface WebAppOpenTimeEditInput {
    organizationSlug: string;
    taskId: number;
}

export interface WebAppOpenTaskCreateInput {
    organizationSlug: string;
}

export type WebAppOpenResult = { ok: true } | { ok: false; error: WebAppError };
