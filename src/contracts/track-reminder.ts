import { BASE_ERROR_CODE } from './errors';
import type { BaseError } from './errors';

export interface TrackReminderSettings {
    enabled: boolean;
    firstReminderMinutes: number;
}

export const TRACK_REMINDER_ERROR_CODE = {
    ...BASE_ERROR_CODE,
    FORBIDDEN: 'forbidden',
    VALIDATION_FAILED: 'validation_failed'
} as const;

export type TrackReminderErrorCode =
    (typeof TRACK_REMINDER_ERROR_CODE)[keyof typeof TRACK_REMINDER_ERROR_CODE];

export type TrackReminderError = BaseError<TrackReminderErrorCode>;

export type TrackReminderSettingsResult =
    { ok: true; settings: TrackReminderSettings } | { ok: false; error: TrackReminderError };
