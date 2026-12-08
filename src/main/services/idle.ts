import { randomUUID } from 'node:crypto';
import type { BrowserWindow } from 'electron';
import { IDLE_ERROR_CODE } from '@/contracts/idle';
import type { IdleError, IdlePrompt, IdleResult } from '@/contracts/idle';
import { TRACKING_STATUS } from '@/contracts/tracking';
import type { TrackingResult } from '@/contracts/tracking';
import { DEFAULT_IDLE_REMINDER_MINUTES } from '@/main/constants/idle';
import { emitIdlePrompt } from '@/main/ipc/idle-events';
import { TrustedDate } from '@/main/services/clock';
import { getDb } from '@/main/services/db';
import {
    consumeIdleWatchSignal,
    isInMeeting,
    startIdleSidecar,
    stopIdleSidecar
} from '@/main/services/idle-sidecar';
import {
    startSuspiciousActivityWatch,
    stopSuspiciousActivityWatch
} from '@/main/services/suspicious-activity';
import type { Instant } from '@/main/types/models';
import { getSnapshot, getTracking, trimRestoredSession } from './tracking';

const IDLE_POLL_MS = 5_000;

interface IdleTransitions {
    pauseAt: (at: Instant) => TrackingResult;
    excludeIdleSpan: (from: Instant) => TrackingResult;
}

interface IdleEpisode {
    prompt: IdlePrompt;
    clientSessionId: string;
    idleStartedMono: number;
}

interface IdleEpisodeRow {
    client_session_id: string;
    episode_id: string;
    idle_started_at: string;
}

let transitions: IdleTransitions | null = null;
let getWindow: (() => BrowserWindow | null) | null = null;
let requestAttention: (() => void) | null = null;
let thresholdMs = DEFAULT_IDLE_REMINDER_MINUTES * 60_000;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let episode: IdleEpisode | null = null;
let lastMeetingMono: number | null = null;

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
    if (!Number.isFinite(minutes) || minutes <= 0) {
        return;
    }

    thresholdMs = minutes * 60_000;
}

export function getPendingPrompt(): IdlePrompt | null {
    return episode?.prompt ?? null;
}

function emit(prompt: IdlePrompt | null): void {
    emitIdlePrompt(getWindow?.() ?? null, prompt);
}

function persistEpisode(value: IdleEpisode): void {
    getDb()
        .prepare(
            `INSERT OR REPLACE INTO idle_episodes (
                client_session_id, episode_id, idle_started_at, created_at
            ) VALUES (?, ?, ?, ?)`
        )
        .run(
            value.clientSessionId,
            value.prompt.episodeId,
            value.prompt.idleStartedAt,
            new TrustedDate().toISOString()
        );
}

function forgetEpisodes(): void {
    getDb().prepare('DELETE FROM idle_episodes').run();
}

function idleInstant(value: IdleEpisode): Instant {
    return { iso: value.prompt.idleStartedAt, mono: value.idleStartedMono };
}

export function clearIdleEpisode(): void {
    if (!episode) {
        return;
    }

    episode = null;
    forgetEpisodes();
    emit(null);
}

export function takePendingIdleInstant(): Instant | null {
    if (!episode) {
        return null;
    }

    const at = idleInstant(episode);

    console.info('[idle] discarded by a manual action', { episodeId: episode.prompt.episodeId });
    clearIdleEpisode();

    return at;
}

export function applyPersistedIdleEpisode(): void {
    const rows = getDb()
        .prepare('SELECT * FROM idle_episodes')
        .all() as unknown as IdleEpisodeRow[];

    if (rows.length === 0) {
        return;
    }

    const current = getTracking();
    const row = rows.find((candidate) => candidate.client_session_id === current?.clientSessionId);

    if (row) {
        trimRestoredSession(row.client_session_id, row.idle_started_at);
        console.info('[idle] discarded after an unclean exit', { episodeId: row.episode_id });
    }

    forgetEpisodes();
}

function raiseEpisode(idleMs: number): void {
    const session = getTracking();

    if (!session) {
        return;
    }

    episode = {
        clientSessionId: session.clientSessionId,
        idleStartedMono: performance.now() - idleMs,
        prompt: {
            episodeId: randomUUID(),
            idleStartedAt: new Date(new TrustedDate().now() - idleMs).toISOString(),
            idleMs,
            task: {
                id: session.taskId,
                title: session.taskTitle,
                projectName: session.projectName
            }
        }
    };

    persistEpisode(episode);
    emit(episode.prompt);
    requestAttention?.();
}

function poll(): void {
    if (episode) {
        return;
    }

    const session = getTracking();

    if (!session || session.status !== TRACKING_STATUS.RUNNING) {
        return;
    }

    const { mouseIdleMs, keyboardIdleMs } = consumeIdleWatchSignal();

    if (isInMeeting()) {
        lastMeetingMono = performance.now();

        return;
    }

    if (mouseIdleMs < thresholdMs || keyboardIdleMs < thresholdMs) {
        return;
    }

    const sinceMeetingMs =
        lastMeetingMono === null ? Infinity : performance.now() - lastMeetingMono;
    const idleMs = Math.min(mouseIdleMs, keyboardIdleMs, sinceMeetingMs);

    if (idleMs < thresholdMs) {
        return;
    }

    raiseEpisode(idleMs);
}

export function startIdleWatch(): void {
    stopIdleWatch();

    lastMeetingMono = null;
    startIdleSidecar();
    startSuspiciousActivityWatch();
    pollTimer = setInterval(poll, IDLE_POLL_MS);
}

export function stopIdleWatch(): void {
    if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
    }

    stopIdleSidecar();
    stopSuspiciousActivityWatch();
    clearIdleEpisode();
}

function failure(code: IdleError['code']): IdleResult {
    return { ok: false, error: { code } };
}

function answer(
    episodeId: string,
    outcome: string,
    resolve: (apply: IdleTransitions, at: Instant) => TrackingResult
): IdleResult {
    if (!episode) {
        return failure(IDLE_ERROR_CODE.NO_PENDING_PROMPT);
    }

    if (episode.prompt.episodeId !== episodeId) {
        return failure(IDLE_ERROR_CODE.STALE_EPISODE);
    }

    if (!transitions) {
        return failure(IDLE_ERROR_CODE.UNKNOWN_ERROR);
    }

    const apply = transitions;
    const at = idleInstant(episode);

    console.info('[idle] answered', { episodeId, outcome });
    clearIdleEpisode();

    const result = resolve(apply, at);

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
    return answer(episodeId, 'working', () => ({ ok: true, tracking: getSnapshot() }));
}

export function markNotWorking(episodeId: string): IdleResult {
    return answer(episodeId, 'not_working', (apply, at) => apply.pauseAt(at));
}

export function dismiss(episodeId: string): IdleResult {
    return answer(episodeId, 'dismissed', (apply, at) => apply.excludeIdleSpan(at));
}
