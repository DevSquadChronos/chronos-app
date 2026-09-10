import { app } from 'electron';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Outcome } from '../../types/global';
import type { RunningPeriod, TrackingSession } from '../../types/models';
import {
    TRACKING_ERROR_CODE,
    TRACKING_STATUS,
    TRACKING_SYNC_STATE,
    type StartTrackingInput,
    type TrackingError,
    type TrackingSnapshot,
    type TrackingSyncState
} from '../../../contracts/tracking';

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

let session: TrackingSession | null = null;
let checkpointTimer: ReturnType<typeof setInterval> | null = null;

function failure(code: TrackingError['code']): Outcome<TrackingSession, TrackingError> {
    return { ok: false, error: { code } };
}

function checkpointPath(): string {
    return join(app.getPath('userData'), CHECKPOINT_FILE_NAME);
}

function elapsedOfOpenPeriod(target: TrackingSession): number {
    if (target.runningSinceMono === null) return 0;

    return Math.round(Math.max(0, performance.now() - target.runningSinceMono));
}

function toCheckpoint(target: TrackingSession, at: string): Checkpoint {
    const periods = target.periods.map((period) => ({ ...period }));
    const open = periods.at(-1);

    if (open && open.endedAt === null) {
        open.endedAt = at;
    }

    return {
        clientSessionId: target.clientSessionId,
        memberId: target.memberId,
        organizationSlug: target.organizationSlug,
        taskId: target.taskId,
        taskTitle: target.taskTitle,
        projectName: target.projectName,
        startedAt: target.startedAt,
        accumulatedMs: target.accumulatedMs + elapsedOfOpenPeriod(target),
        periods
    };
}

function clearCheckpoint(): void {
    try {
        rmSync(checkpointPath(), { force: true });
    } catch {
        //
    }
}

function writeCheckpoint(): void {
    if (!session) return;

    try {
        writeFileSync(
            checkpointPath(),
            JSON.stringify(toCheckpoint(session, new Date().toISOString())),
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

export function restoreSession(memberId: string): TrackingSession | null {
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

    session = {
        ...checkpoint.data,
        periods: checkpoint.data.periods.map((period) => ({ ...period })),
        status: TRACKING_STATUS.PAUSED,
        runningSince: null,
        runningSinceMono: null,
        syncState: TRACKING_SYNC_STATE.PENDING,
        timeEntryId: null
    };

    return session;
}

export function getSession(): TrackingSession | null {
    return session;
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
        syncState: value.syncState
    };
}

export function getSnapshot(): TrackingSnapshot | null {
    return toSnapshot(session);
}

export function setSyncState(
    clientSessionId: string,
    syncState: TrackingSyncState
): TrackingSession | null {
    if (!session || session.clientSessionId !== clientSessionId) return null;

    session.syncState = syncState;
    return session;
}

export function setTimeEntryId(
    clientSessionId: string,
    timeEntryId: number | null
): TrackingSession | null {
    if (!session || session.clientSessionId !== clientSessionId) return null;

    session.timeEntryId = timeEntryId;
    return session;
}

function closeOpenPeriod(target: TrackingSession, endedAt: string): void {
    const open = target.periods.at(-1);

    if (open && open.endedAt === null) {
        open.endedAt = endedAt;
    }

    if (target.runningSinceMono !== null) {
        target.accumulatedMs += Math.round(
            Math.max(0, performance.now() - target.runningSinceMono)
        );
    }

    target.runningSince = null;
    target.runningSinceMono = null;
}

export function startSession(
    input: StartTrackingInput,
    memberId: string
): Outcome<TrackingSession, TrackingError> {
    if (session) return failure(TRACKING_ERROR_CODE.ALREADY_TRACKING);

    const startedAt = new Date().toISOString();

    session = {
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

    return { ok: true, value: session };
}

export function pauseSession(): Outcome<TrackingSession, TrackingError> {
    if (!session) return failure(TRACKING_ERROR_CODE.NOT_TRACKING);
    if (session.status !== TRACKING_STATUS.RUNNING) return failure(TRACKING_ERROR_CODE.NOT_RUNNING);

    closeOpenPeriod(session, new Date().toISOString());
    session.status = TRACKING_STATUS.PAUSED;
    session.syncState = TRACKING_SYNC_STATE.PENDING;
    session.timeEntryId = null;

    stopCheckpointTimer();
    writeCheckpoint();

    return { ok: true, value: session };
}

export function resumeSession(): Outcome<TrackingSession, TrackingError> {
    if (!session) return failure(TRACKING_ERROR_CODE.NOT_TRACKING);
    if (session.status !== TRACKING_STATUS.PAUSED) return failure(TRACKING_ERROR_CODE.NOT_PAUSED);

    const startedAt = new Date().toISOString();

    session.periods.push({ startedAt, endedAt: null });
    session.status = TRACKING_STATUS.RUNNING;
    session.runningSince = Date.now();
    session.runningSinceMono = performance.now();
    session.syncState = TRACKING_SYNC_STATE.PENDING;
    session.timeEntryId = null;

    writeCheckpoint();
    startCheckpointTimer();

    return { ok: true, value: session };
}

export function switchSession(
    input: StartTrackingInput,
    memberId: string
): Outcome<{ closed: TrackingSession | null; opened: TrackingSession }, TrackingError> {
    if (!session) return { ok: false, error: { code: TRACKING_ERROR_CODE.NOT_TRACKING } };

    if (session.taskId === input.taskId && session.organizationSlug === input.organizationSlug) {
        return { ok: true, value: { closed: null, opened: session } };
    }

    const at = Date.now();
    const boundary = new Date(at).toISOString();

    if (session.status === TRACKING_STATUS.RUNNING) {
        closeOpenPeriod(session, boundary);
    }

    session.status = TRACKING_STATUS.PAUSED;
    session.syncState = TRACKING_SYNC_STATE.PENDING;
    session.timeEntryId = null;

    const closed = session;

    session = {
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
        runningSinceMono: performance.now(),
        periods: [{ startedAt: boundary, endedAt: null }],
        syncState: TRACKING_SYNC_STATE.PENDING,
        timeEntryId: null
    };

    writeCheckpoint();
    startCheckpointTimer();

    return { ok: true, value: { closed, opened: session } };
}

export function abandonSession(): TrackingSession | null {
    if (!session) return null;

    writeCheckpoint();
    stopCheckpointTimer();

    const abandoned = session;
    session = null;

    return abandoned;
}
