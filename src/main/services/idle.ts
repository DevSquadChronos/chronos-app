import { powerMonitor, type BrowserWindow } from 'electron';
import { randomUUID } from 'node:crypto';
import { TRACKING_STATUS, type TrackingResult } from '../../contracts/tracking';
import {
    IDLE_ERROR_CODE,
    type IdleError,
    type IdlePrompt,
    type IdleResult
} from '../../contracts/idle';
import { DEFAULT_IDLE_REMINDER_MINUTES } from '../constants/idle';
import type { Instant } from '../types/models';
import { emitIdlePrompt } from '../ipc/tracking-events';
import { getTracking } from './tracking';

const IDLE_POLL_MS = 5_000;
const IDLE_RESPONSE_WINDOW_MS = 60_000;

interface IdleTransitions {
    pauseAt: (at: Instant) => TrackingResult;
    resumeAt: (at: Instant) => TrackingResult;
    stop: () => TrackingResult;
}

interface IdleEpisode {
    idleStartedAt: Instant;
    prompt: IdlePrompt;
}

let transitions: IdleTransitions | null = null;
let getWindow: (() => BrowserWindow | null) | null = null;
let requestAttention: (() => void) | null = null;
let thresholdMs = DEFAULT_IDLE_REMINDER_MINUTES * 60_000;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let expiryTimer: ReturnType<typeof setTimeout> | null = null;
let episode: IdleEpisode | null = null;
let readFailureReported = false;

export function setIdleTransitions(value: IdleTransitions): void {
    transitions = value;
}

export function setIdleWindowProvider(provider: () => BrowserWindow | null): void {
    getWindow = provider;
}

export function setIdleAttentionHandler(handler: () => void): void {
    requestAttention = handler;
}

export function setIdleThresholdMinutes(minutes: number): void {
    if (!Number.isFinite(minutes) || minutes <= 0) return;

    thresholdMs = minutes * 60_000;
}

export function getPendingPrompt(): IdlePrompt | null {
    return episode?.prompt ?? null;
}

function emit(prompt: IdlePrompt | null): void {
    emitIdlePrompt(getWindow?.() ?? null, prompt);
}

function stopExpiryTimer(): void {
    if (expiryTimer === null) return;

    clearTimeout(expiryTimer);
    expiryTimer = null;
}

export function clearIdleEpisode(): void {
    if (!episode) return;

    stopExpiryTimer();
    episode = null;
    emit(null);
}

function expireEpisode(): void {
    clearIdleEpisode();
    transitions?.stop();
}

function readIdleSeconds(): number | null {
    try {
        const seconds = powerMonitor.getSystemIdleTime();

        readFailureReported = false;

        return seconds;
    } catch (error) {
        if (!readFailureReported) {
            readFailureReported = true;
            console.error('[idle] failed to read system idle time', error);
        }

        return null;
    }
}

function raiseEpisode(idleMs: number): void {
    const session = getTracking();

    if (!session || !transitions) return;

    const idleStartedAt: Instant = {
        iso: new Date(Date.now() - idleMs).toISOString(),
        mono: performance.now() - idleMs
    };

    if (!transitions.pauseAt(idleStartedAt).ok) return;

    episode = {
        idleStartedAt,
        prompt: {
            episodeId: randomUUID(),
            idleStartedAt: idleStartedAt.iso,
            idleMs,
            expiresAt: Date.now() + IDLE_RESPONSE_WINDOW_MS,
            responseWindowMs: IDLE_RESPONSE_WINDOW_MS,
            task: {
                id: session.taskId,
                title: session.taskTitle,
                projectName: session.projectName
            }
        }
    };

    expiryTimer = setTimeout(expireEpisode, IDLE_RESPONSE_WINDOW_MS);

    emit(episode.prompt);
    requestAttention?.();
}

function poll(): void {
    if (episode) return;

    const session = getTracking();

    if (!session || session.status !== TRACKING_STATUS.RUNNING) return;

    const idleSeconds = readIdleSeconds();

    if (idleSeconds === null) return;

    const idleMs = idleSeconds * 1000;

    if (idleMs < thresholdMs) return;

    raiseEpisode(idleMs);
}

export function startIdleWatch(): void {
    stopIdleWatch();

    pollTimer = setInterval(poll, IDLE_POLL_MS);
}

export function stopIdleWatch(): void {
    if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
    }

    clearIdleEpisode();
    readFailureReported = false;
}

function failure(code: IdleError['code']): IdleResult {
    return { ok: false, error: { code } };
}

function answer(
    episodeId: string,
    resolve: (current: IdleEpisode, apply: IdleTransitions) => TrackingResult
): IdleResult {
    if (!episode) return failure(IDLE_ERROR_CODE.NO_PENDING_PROMPT);
    if (episode.prompt.episodeId !== episodeId) return failure(IDLE_ERROR_CODE.STALE_EPISODE);
    if (!transitions) return failure(IDLE_ERROR_CODE.UNKNOWN_ERROR);

    const current = episode;
    const apply = transitions;

    clearIdleEpisode();

    const result = resolve(current, apply);

    if (!result.ok) {
        return failure(
            result.error.code === IDLE_ERROR_CODE.SESSION_EXPIRED
                ? IDLE_ERROR_CODE.SESSION_EXPIRED
                : IDLE_ERROR_CODE.UNKNOWN_ERROR
        );
    }

    return { ok: true, tracking: result.tracking };
}

export function markWorking(episodeId: string): IdleResult {
    return answer(episodeId, (current, apply) => apply.resumeAt(current.idleStartedAt));
}

export function markNotWorking(episodeId: string): IdleResult {
    return answer(episodeId, (_current, apply) => apply.stop());
}
