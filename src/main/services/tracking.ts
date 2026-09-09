import { app } from 'electron';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Outcome } from '../types/global';
import type {
    RunningPeriod,
    StartTrackingInput,
    TrackingSession,
    TrackingSnapshot,
    TrackingSyncState
} from '../types/models';
import type { TrackingError } from '../constants/tracking-error';

const CHECKPOINT_FILE_NAME = 'tracking.json';
const CHECKPOINT_MAX_BYTES = 64 * 1024;
const CHECKPOINT_INTERVAL_MS = 15_000;

interface Checkpoint {
    clientSessionId: string;
    memberId: string;
    organizationSlug: string;
    taskId: number;
    taskTitle: string;
    projectName: string;
    startedAt: string;
    accumulatedMs: number;
    periods: RunningPeriod[];
}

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

function isValidPeriod(value: unknown): value is RunningPeriod {
    if (!value || typeof value !== 'object') return false;

    const period = value as Record<string, unknown>;

    return (
        typeof period.startedAt === 'string' &&
        (period.endedAt === null || typeof period.endedAt === 'string')
    );
}

function isValidCheckpoint(value: unknown): value is Checkpoint {
    if (!value || typeof value !== 'object') return false;

    const candidate = value as Record<string, unknown>;

    return (
        typeof candidate.clientSessionId === 'string' &&
        typeof candidate.memberId === 'string' &&
        candidate.memberId.length > 0 &&
        typeof candidate.organizationSlug === 'string' &&
        typeof candidate.taskId === 'number' &&
        Number.isSafeInteger(candidate.taskId) &&
        candidate.taskId > 0 &&
        typeof candidate.taskTitle === 'string' &&
        typeof candidate.projectName === 'string' &&
        typeof candidate.startedAt === 'string' &&
        typeof candidate.accumulatedMs === 'number' &&
        candidate.accumulatedMs >= 0 &&
        Array.isArray(candidate.periods) &&
        candidate.periods.every(isValidPeriod)
    );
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

    if (!isValidCheckpoint(parsed)) {
        clearCheckpoint();
        return null;
    }

    if (parsed.memberId !== memberId) {
        return null;
    }

    session = {
        ...parsed,
        periods: parsed.periods.map((period) => ({ ...period })),
        status: 'paused',
        endedAt: null,
        runningSince: null,
        runningSinceMono: null,
        syncState: 'pending'
    };

    return session;
}

export function getSession(): TrackingSession | null {
    return session;
}

export function toSnapshot(value: TrackingSession | null): TrackingSnapshot | null {
    if (!value || value.status === 'stopped') return null;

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
    if (session) return failure('already_tracking');

    const startedAt = new Date().toISOString();

    session = {
        clientSessionId: randomUUID(),
        memberId,
        organizationSlug: input.organizationSlug,
        taskId: input.taskId,
        taskTitle: input.taskTitle,
        projectName: input.projectName,
        status: 'running',
        startedAt,
        endedAt: null,
        accumulatedMs: 0,
        runningSince: Date.now(),
        runningSinceMono: performance.now(),
        periods: [{ startedAt, endedAt: null }],
        syncState: 'pending'
    };

    writeCheckpoint();
    startCheckpointTimer();

    return { ok: true, value: session };
}

export function pauseSession(): Outcome<TrackingSession, TrackingError> {
    if (!session) return failure('not_tracking');
    if (session.status !== 'running') return failure('not_running');

    closeOpenPeriod(session, new Date().toISOString());
    session.status = 'paused';
    session.syncState = 'pending';

    stopCheckpointTimer();
    writeCheckpoint();

    return { ok: true, value: session };
}

export function resumeSession(): Outcome<TrackingSession, TrackingError> {
    if (!session) return failure('not_tracking');
    if (session.status !== 'paused') return failure('not_paused');

    const startedAt = new Date().toISOString();

    session.periods.push({ startedAt, endedAt: null });
    session.status = 'running';
    session.runningSince = Date.now();
    session.runningSinceMono = performance.now();
    session.syncState = 'pending';

    writeCheckpoint();
    startCheckpointTimer();

    return { ok: true, value: session };
}

export function stopSession(): Outcome<TrackingSession, TrackingError> {
    if (!session) return failure('not_tracking');

    const endedAt = new Date().toISOString();

    if (session.status === 'running') {
        closeOpenPeriod(session, endedAt);
    }

    session.status = 'stopped';
    session.endedAt = endedAt;
    session.syncState = 'pending';

    const finished = session;
    session = null;

    stopCheckpointTimer();
    clearCheckpoint();

    return { ok: true, value: finished };
}

export function switchSession(
    input: StartTrackingInput,
    memberId: string
): Outcome<{ closed: TrackingSession | null; opened: TrackingSession }, TrackingError> {
    if (!session) return { ok: false, error: { code: 'not_tracking' } };

    if (session.taskId === input.taskId && session.organizationSlug === input.organizationSlug) {
        return { ok: true, value: { closed: null, opened: session } };
    }

    const at = Date.now();
    const boundary = new Date(at).toISOString();

    if (session.status === 'running') {
        closeOpenPeriod(session, boundary);
    }

    session.status = 'stopped';
    session.endedAt = boundary;
    session.syncState = 'pending';

    const closed = session;

    session = {
        clientSessionId: randomUUID(),
        memberId,
        organizationSlug: input.organizationSlug,
        taskId: input.taskId,
        taskTitle: input.taskTitle,
        projectName: input.projectName,
        status: 'running',
        startedAt: boundary,
        endedAt: null,
        accumulatedMs: 0,
        runningSince: at,
        runningSinceMono: performance.now(),
        periods: [{ startedAt: boundary, endedAt: null }],
        syncState: 'pending'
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
