import { BASE_ERROR_CODE, type BaseError } from './errors';
import type { TrackingSnapshot } from './tracking';

export interface IdlePrompt {
    episodeId: string;
    idleStartedAt: string;
    idleMs: number;
    expiresAt: number;
    responseWindowMs: number;
    task: { id: number; title: string; projectName: string };
}

export const IDLE_ERROR_CODE = {
    SESSION_EXPIRED: BASE_ERROR_CODE.SESSION_EXPIRED,
    UNKNOWN_ERROR: BASE_ERROR_CODE.UNKNOWN_ERROR,
    NO_PENDING_PROMPT: 'no_pending_prompt',
    STALE_EPISODE: 'stale_episode'
} as const;

export type IdleErrorCode = (typeof IDLE_ERROR_CODE)[keyof typeof IDLE_ERROR_CODE];

export interface IdleError extends BaseError<IdleErrorCode> {}

export type IdleResult =
    { ok: true; tracking: TrackingSnapshot | null } | { ok: false; error: IdleError };

export interface GetIdlePromptResult {
    ok: true;
    prompt: IdlePrompt | null;
}
