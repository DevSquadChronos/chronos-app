import { app } from 'electron';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Outcome } from '@/main/types/global';
import type { Instant, RunningPeriod, TrackingSession } from '@/main/types/models';
import {
    TRACKING_ERROR_CODE,
    TRACKING_STATUS,
    TRACKING_SYNC_STATE,
    type StartTrackingInput,
    type TrackingError,
    type TrackingSnapshot,
    type TrackingSyncState
} from '@/contracts/tracking';
import { getDailyBaselineMs } from '@/main/services/tracking/daily-elapsed';

const CHECKPOINT_FILE_NAME = 'tracking.json';
const CHECKPOINT_MAX_BYTES = 64 * 1024;
const CHECKPOINT_INTERVAL_MS = 15_000;

const periodSchema = z.object({
    startedAt: z.string(),
    endedAt: z.string().nullable()
}) satisfies z.ZodType<RunningPeriod, unknown>;

const checkpointSchema = z.object({
    clientSessionId: z.string(),
    memberId: z.string().min(1),
    organizationSlug: z.string(),
    taskId: z.number().int().positive(),
    taskTitle: z.string(),
    projectName: z.string(),
    startedAt: z.string(),
    accumulatedMs: z.number().min(0),
    periods: z.array(periodSchema)
});

type Checkpoint = z.infer<typeof checkpointSchema>;

let tracking: TrackingSession | null = null;
let checkpointTimer: ReturnType<typeof setInterval> | null = null;

function failure(code: TrackingError['code']): Outcome<TrackingSession, TrackingError> {
    return { ok: false, error: { code } };
}

function checkpointPath(): string {
    return join(app.getPath('userData'), CHECKPOINT_FILE_NAME);
}

export function instantNow(): Instant {
    return { iso: new Date().toISOString(), mono: performance.now() };
}

function elapsedUntil(target: TrackingSession, mono: number): number {
    if (target.runningSinceMono === null) return 0;

    return Math.round(Math.max(0, mono - target.runningSinceMono));
}

function elapsedOfOpenPeriod(target: TrackingSession): number {
    return elapsedUntil(target, performance.now());
}

function toCheckpoint(target: TrackingSession, at: string): Checkpoint {
    const periods = target.periods.map((period) => ({ ...period }));
    const open = periods.at(-1);

    if (open && open.endedAt === null) {
        open.endedAt = at;
    }

    return checkpointSchema.parse({
        ...target,
        accumulatedMs: target.accumulatedMs + elapsedOfOpenPeriod(target),
        periods
    });
}

function clearCheckpoint(): void {
    try {
        rmSync(checkpointPath(), { force: true });
    } catch {
        //
    }
}

function writeCheckpoint(): void {
    if (!tracking) return;

    try {
        writeFileSync(
            checkpointPath(),
            JSON.stringify(toCheckpoint(tracking, new Date().toISOString())),
            { mode: 0o600 }
        );
    } catch {
        //
    }
}

function stopCheckpointTimer(): void {
    if (!checkpointTimer) return;

    clearInterval(checkpointTimer);
    checkpointTimer = null;
}

function startCheckpointTimer(): void {
    stopCheckpointTimer();
    checkpointTimer = setInterval(writeCheckpoint, CHECKPOINT_INTERVAL_MS);
}

export function checkpointNow(): void {
    writeCheckpoint();
}

export function restoreTracking(memberId: string): TrackingSession | null {
    const filePath = checkpointPath();

    if (!existsSync(filePath)) return null;

    let parsed: unknown = null;

    try {
        if (statSync(filePath).size > CHECKPOINT_MAX_BYTES) {
            clearCheckpoint();
            return null;
        }

        parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    } catch {
        clearCheckpoint();
        return null;
    }

    const checkpoint = checkpointSchema.safeParse(parsed);

    if (!checkpoint.success) {
        clearCheckpoint();
        return null;
    }

    if (checkpoint.data.memberId !== memberId) {
        return null;
    }

    tracking = {
        ...checkpoint.data,
        periods: checkpoint.data.periods.map((period) => ({ ...period })),
        status: TRACKING_STATUS.PAUSED,
        runningSince: null,
        runningSinceMono: null,
        syncState: TRACKING_SYNC_STATE.PENDING,
        timeEntryId: null
    };

    return tracking;
}

export function getTracking(): TrackingSession | null {
    return tracking;
}

export function toSnapshot(value: TrackingSession | null): TrackingSnapshot | null {
    if (!value) return null;

    return {
        sessionId: value.clientSessionId,
        organizationSlug: value.organizationSlug,
        task: { id: value.taskId, title: value.taskTitle, projectName: value.projectName },
        status: value.status,
        startedAt: value.startedAt,
        accumulatedMs: value.accumulatedMs,
        runningSince: value.runningSince,
        syncState: value.syncState,
        dailyBaselineMs: getDailyBaselineMs(value.taskId)
    };
}

export function getSnapshot(): TrackingSnapshot | null {
    return toSnapshot(tracking);
}

export function setSyncState(
    clientSessionId: string,
    syncState: TrackingSyncState
): TrackingSession | null {
    if (!tracking || tracking.clientSessionId !== clientSessionId) return null;

    tracking.syncState = syncState;
    return tracking;
}

export function setTimeEntryId(
    clientSessionId: string,
    timeEntryId: number | null
): TrackingSession | null {
    if (!tracking || tracking.clientSessionId !== clientSessionId) return null;

    tracking.timeEntryId = timeEntryId;
    return tracking;
}

function closeOpenPeriod(target: TrackingSession, at: Instant): void {
    const open = target.periods.at(-1);

    if (open && open.endedAt === null) {
        open.endedAt = at.iso < open.startedAt ? open.startedAt : at.iso;
    }

    target.accumulatedMs += elapsedUntil(target, at.mono);

    target.runningSince = null;
    target.runningSinceMono = null;
}

export function startTracking(
    input: StartTrackingInput,
    memberId: string
): Outcome<TrackingSession, TrackingError> {
    if (tracking) return failure(TRACKING_ERROR_CODE.ALREADY_TRACKING);

    const startedAt = new Date().toISOString();

    tracking = {
        clientSessionId: randomUUID(),
        memberId,
        organizationSlug: input.organizationSlug,
        taskId: input.taskId,
        taskTitle: input.taskTitle,
        projectName: input.projectName,
        status: TRACKING_STATUS.RUNNING,
        startedAt,
        accumulatedMs: 0,
        runningSince: Date.now(),
        runningSinceMono: performance.now(),
        periods: [{ startedAt, endedAt: null }],
        syncState: TRACKING_SYNC_STATE.PENDING,
        timeEntryId: null
    };

    writeCheckpoint();
    startCheckpointTimer();

    return { ok: true, value: tracking };
}

export function pauseTracking(at: Instant = instantNow()): Outcome<TrackingSession, TrackingError> {
    if (!tracking) return failure(TRACKING_ERROR_CODE.NOT_TRACKING);
    if (tracking.status !== TRACKING_STATUS.RUNNING)
        return failure(TRACKING_ERROR_CODE.NOT_RUNNING);

    closeOpenPeriod(tracking, at);
    tracking.status = TRACKING_STATUS.PAUSED;
    tracking.syncState = TRACKING_SYNC_STATE.PENDING;
    tracking.timeEntryId = null;

    stopCheckpointTimer();
    writeCheckpoint();

    return { ok: true, value: tracking };
}

export function resumeTracking(
    at: Instant = instantNow()
): Outcome<TrackingSession, TrackingError> {
    if (!tracking) return failure(TRACKING_ERROR_CODE.NOT_TRACKING);
    if (tracking.status !== TRACKING_STATUS.PAUSED) return failure(TRACKING_ERROR_CODE.NOT_PAUSED);

    const earliest = tracking.periods.at(-1)?.endedAt ?? tracking.startedAt;
    const startedAtMs = Math.max(Date.parse(at.iso), Date.parse(earliest));
    const startedAt = new Date(startedAtMs).toISOString();

    tracking.periods.push({ startedAt, endedAt: null });
    tracking.status = TRACKING_STATUS.RUNNING;
    tracking.runningSince = startedAtMs;
    tracking.runningSinceMono = at.mono + (startedAtMs - Date.parse(at.iso));
    tracking.syncState = TRACKING_SYNC_STATE.PENDING;
    tracking.timeEntryId = null;

    writeCheckpoint();
    startCheckpointTimer();

    return { ok: true, value: tracking };
}

export function switchTracking(
    input: StartTrackingInput,
    memberId: string
): Outcome<{ closed: TrackingSession | null; opened: TrackingSession }, TrackingError> {
    if (!tracking) return { ok: false, error: { code: TRACKING_ERROR_CODE.NOT_TRACKING } };

    if (tracking.taskId === input.taskId && tracking.organizationSlug === input.organizationSlug) {
        return { ok: true, value: { closed: null, opened: tracking } };
    }

    const instant = instantNow();
    const at = Date.parse(instant.iso);
    const boundary = instant.iso;

    if (tracking.status === TRACKING_STATUS.RUNNING) {
        closeOpenPeriod(tracking, instant);
    }

    tracking.status = TRACKING_STATUS.PAUSED;
    tracking.syncState = TRACKING_SYNC_STATE.PENDING;
    tracking.timeEntryId = null;

    const closed = tracking;

    tracking = {
        clientSessionId: randomUUID(),
        memberId,
        organizationSlug: input.organizationSlug,
        taskId: input.taskId,
        taskTitle: input.taskTitle,
        projectName: input.projectName,
        status: TRACKING_STATUS.RUNNING,
        startedAt: boundary,
        accumulatedMs: 0,
        runningSince: at,
        runningSinceMono: instant.mono,
        periods: [{ startedAt: boundary, endedAt: null }],
        syncState: TRACKING_SYNC_STATE.PENDING,
        timeEntryId: null
    };

    writeCheckpoint();
    startCheckpointTimer();

    return { ok: true, value: { closed, opened: tracking } };
}

export function abandonTracking(): TrackingSession | null {
    if (!tracking) return null;

    writeCheckpoint();
    stopCheckpointTimer();

    const abandoned = tracking;
    tracking = null;

    return abandoned;
}
