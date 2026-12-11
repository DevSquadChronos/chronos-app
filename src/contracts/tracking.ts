import { BASE_ERROR_CODE } from './errors';
import type { BaseError } from './errors';

export const TRACKING_STATUS = {
    RUNNING: 'running',
    PAUSED: 'paused'
} as const;

export type TrackingStatus = (typeof TRACKING_STATUS)[keyof typeof TRACKING_STATUS];

export const TRACKING_SYNC_STATE = {
    SYNCED: 'synced',
    PENDING: 'pending',
    FAILED: 'failed',
    REJECTED: 'rejected'
} as const;

export type TrackingSyncState = (typeof TRACKING_SYNC_STATE)[keyof typeof TRACKING_SYNC_STATE];

export interface TrackingSnapshot {
    sessionId: string;
    organizationSlug: string;
    task: { id: number; title: string; projectName: string };
    status: TrackingStatus;
    startedAt: string;
    durationMs: number;
    runningSince: number | null;
    syncState: TrackingSyncState;
    dailyBaselineMs: number;
}

export interface StartTrackingInput {
    organizationSlug: string;
    taskId: number;
    taskTitle: string;
    projectName: string;
}

export const TRACKING_ERROR_CODE = {
    SESSION_EXPIRED: BASE_ERROR_CODE.SESSION_EXPIRED,
    UNKNOWN_ERROR: BASE_ERROR_CODE.UNKNOWN_ERROR,
    SESSION_REJECTED: 'session_rejected',
    PROJECT_ARCHIVED: 'project_archived',
    ALREADY_TRACKING: 'already_tracking',
    NOT_TRACKING: 'not_tracking',
    NOT_RUNNING: 'not_running',
    NOT_PAUSED: 'not_paused'
} as const;

export type TrackingErrorCode = (typeof TRACKING_ERROR_CODE)[keyof typeof TRACKING_ERROR_CODE];

export type TrackingError = BaseError<TrackingErrorCode>;

export type TrackingResult =
    { ok: true; tracking: TrackingSnapshot | null } | { ok: false; error: TrackingError };
