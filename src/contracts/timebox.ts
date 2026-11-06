import type { BaseError } from './errors';
import { TASKS_ERROR_CODE } from './organizations';

export const TIMEBOX_COUNTS = {
    TODAY: 'today',
    ALL_TIME: 'all_time'
} as const;

export type TimeboxCounts = (typeof TIMEBOX_COUNTS)[keyof typeof TIMEBOX_COUNTS];

export const TIMEBOX_ON_LIMIT = {
    NOTIFY: 'notify',
    NOTIFY_AND_PAUSE: 'notify_and_pause'
} as const;

export type TimeboxOnLimit = (typeof TIMEBOX_ON_LIMIT)[keyof typeof TIMEBOX_ON_LIMIT];

export interface TimeboxDraft {
    limitSeconds: number;
    counts: TimeboxCounts;
    onLimit: TimeboxOnLimit;
    warnBeforeLimit: boolean;
}

export interface Timebox extends TimeboxDraft {
    taskId: number;
    warningSent: boolean;
    limitSent: boolean;
}

export const TIMEBOX_ERROR_CODE = {
    ...TASKS_ERROR_CODE,
    NOT_FOUND: 'not_found',
    VALIDATION_FAILED: 'validation_failed'
} as const;

export type TimeboxErrorCode = (typeof TIMEBOX_ERROR_CODE)[keyof typeof TIMEBOX_ERROR_CODE];

export type TimeboxField = 'limitSeconds' | 'counts' | 'onLimit' | 'warnBeforeLimit' | 'taskId';

export type TimeboxFieldErrors = Partial<Record<TimeboxField, string>>;

export interface TimeboxError extends BaseError<TimeboxErrorCode> {
    fields?: TimeboxFieldErrors;
}

export type SaveTimeboxResult = { ok: true; timebox: Timebox } | { ok: false; error: TimeboxError };

export type RemoveTimeboxResult = { ok: true; taskId: number } | { ok: false; error: TimeboxError };

export const TIMEBOX_ALERT_KIND = {
    WARNING: 'warning',
    LIMIT: 'limit'
} as const;

export type TimeboxAlertKind = (typeof TIMEBOX_ALERT_KIND)[keyof typeof TIMEBOX_ALERT_KIND];

export interface TimeboxAlert {
    organizationSlug: string;
    taskId: number;
    taskTitle: string;
    kind: TimeboxAlertKind;
    limitSeconds: number;
    paused: boolean;
}
