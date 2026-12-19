import { randomUUID } from 'node:crypto';
import { TRACKING_ERROR_CODE, TRACKING_STATUS, TRACKING_SYNC_STATE } from '@/contracts/tracking';
import type {
    StartTrackingInput,
    TrackingError,
    TrackingSnapshot,
    TrackingStatus,
    TrackingSyncState
} from '@/contracts/tracking';
import { startOfDay } from '@/helpers/periods';
import { AWAITING_RECORD_TTL_MS } from '@/main/constants/reconcile';
import { trustedInstant, TrustedDate } from '@/main/services/clock';
import { getDb } from '@/main/services/db';
import { intactRows, sealRow, verifyRow } from '@/main/services/integrity';
import { getDailyBaselineMs } from '@/main/services/tracking/daily-elapsed';
import type { Outcome } from '@/main/types/global';
import type {
    AcceptedPeriod,
    AwaitingRecordSession,
    Instant,
    RunningPeriod,
    SentTrackingState,
    TrackingSession
} from '@/main/types/models';

const CHECKPOINT_INTERVAL_MS = 15_000;

interface TrackedSessionRow {
    client_session_id: string;
    organization_slug: string;
    user_id: string;
    task_id: number;
    task_title: string;
    project_name: string;
    status: TrackingStatus;
    started_at: string;
    duration_ms: number;
    periods_json: string;
    sync_state: TrackingSyncState;
    is_current: number;
    integrity: string | null;
}

let tracking: TrackingSession | null = null;
let accepted: {
    sessionId: string;
    entries: Map<string, number>;
    adjustments: Map<string, number>;
} | null = null;
let upsertAccepted: { sessionId: string; at: number } | null = null;
let checkpointTimer: ReturnType<typeof setInterval> | null = null;
let awaitingRecord: AwaitingRecordSession[] = [];

function failure(code: TrackingError['code']): Outcome<TrackingSession, TrackingError> {
    return { ok: false, error: { code } };
}

export function instantNow(): Instant {
    return trustedInstant();
}

function elapsedUntil(target: TrackingSession, mono: number): number {
    if (target.runningSinceMono === null) {
        return 0;
    }

    return Math.round(Math.max(0, mono - target.runningSinceMono));
}

export function elapsedOfOpenPeriodMs(target: TrackingSession): number {
    return elapsedUntil(target, performance.now());
}

function closedPeriodsAt(target: TrackingSession, at: string): RunningPeriod[] {
    const periods = target.periods.map((period) => ({ ...period }));
    const open = periods.at(-1);

    if (open && open.endedAt === null) {
        open.endedAt = at;
    }

    return periods;
}

function rowToSession(row: TrackedSessionRow): TrackingSession {
    return {
        clientSessionId: row.client_session_id,
        userId: row.user_id,
        organizationSlug: row.organization_slug,
        taskId: row.task_id,
        taskTitle: row.task_title,
        projectName: row.project_name,
        status: row.status,
        startedAt: row.started_at,
        durationMs: row.duration_ms,
        runningSince: null,
        runningSinceMono: null,
        periods: JSON.parse(row.periods_json) as RunningPeriod[],
        syncState: row.sync_state
    };
}

function upsertRow(
    target: TrackingSession,
    durationMs: number,
    periods: RunningPeriod[],
    isCurrent: boolean
): void {
    const db = getDb();
    const at = new TrustedDate().toISOString();
    const periodsJson = JSON.stringify(periods);
    const integrity = sealRow('tracking_sessions', {
        client_session_id: target.clientSessionId,
        organization_slug: target.organizationSlug,
        user_id: target.userId,
        task_id: target.taskId,
        status: target.status,
        started_at: target.startedAt,
        duration_ms: durationMs,
        periods_json: periodsJson
    });

    if (isCurrent) {
        db.prepare(
            `DELETE FROM tracking_sessions
             WHERE is_current = 1 AND client_session_id != ? AND sync_state = 'synced'`
        ).run(target.clientSessionId);
        db.prepare(
            `UPDATE tracking_sessions SET is_current = 0
             WHERE is_current = 1 AND client_session_id != ?`
        ).run(target.clientSessionId);
    }

    db.prepare(
        `INSERT INTO tracking_sessions (
            client_session_id, organization_slug, user_id, task_id, task_title,
            project_name, status, started_at, duration_ms, periods_json,
            sync_state, is_current, updated_at, integrity
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(client_session_id) DO UPDATE SET
            organization_slug = excluded.organization_slug,
            user_id = excluded.user_id,
            task_id = excluded.task_id,
            task_title = excluded.task_title,
            project_name = excluded.project_name,
            status = excluded.status,
            started_at = excluded.started_at,
            duration_ms = excluded.duration_ms,
            periods_json = excluded.periods_json,
            sync_state = excluded.sync_state,
            is_current = excluded.is_current,
            updated_at = excluded.updated_at,
            integrity = excluded.integrity`
    ).run(
        target.clientSessionId,
        target.organizationSlug,
        target.userId,
        target.taskId,
        target.taskTitle,
        target.projectName,
        target.status,
        target.startedAt,
        durationMs,
        periodsJson,
        target.syncState,
        isCurrent ? 1 : 0,
        at,
        integrity
    );
}

function deleteRow(clientSessionId: string): void {
    getDb()
        .prepare('DELETE FROM tracking_sessions WHERE client_session_id = ?')
        .run(clientSessionId);
}

function writeCheckpoint(target: TrackingSession | null = tracking): void {
    if (!target) {
        return;
    }

    const at = new TrustedDate().toISOString();

    upsertRow(
        target,
        target.durationMs + elapsedOfOpenPeriodMs(target),
        closedPeriodsAt(target, at),
        true
    );
}

function stopCheckpointTimer(): void {
    if (!checkpointTimer) {
        return;
    }

    clearInterval(checkpointTimer);
    checkpointTimer = null;
}

function startCheckpointTimer(): void {
    stopCheckpointTimer();
    checkpointTimer = setInterval(() => writeCheckpoint(), CHECKPOINT_INTERVAL_MS);
}

export function checkpointNow(): void {
    writeCheckpoint();
}

export function restoreTracking(userId: string): TrackingSession | null {
    if (tracking && tracking.userId !== userId) {
        abandonTracking();
    }

    const row = getDb()
        .prepare('SELECT * FROM tracking_sessions WHERE user_id = ? AND is_current = 1')
        .get(userId) as TrackedSessionRow | undefined;

    if (!row || !verifyRow('tracking_sessions', row)) {
        return null;
    }

    tracking = {
        ...rowToSession(row),
        status: TRACKING_STATUS.PAUSED,
        syncState: TRACKING_SYNC_STATE.PENDING
    };

    return tracking;
}

export function getTracking(): TrackingSession | null {
    return tracking;
}

function adjustmentMsOf(value: TrackingSession, todayStartMs: number): number {
    if (accepted?.sessionId !== value.clientSessionId) {
        return 0;
    }

    let total = 0;

    for (const [startedAt, adjustment] of accepted.adjustments) {
        if (Date.parse(startedAt) >= todayStartMs) {
            total += adjustment;
        }
    }

    return total;
}

function earlierDaysMsOf(value: TrackingSession, todayStartMs: number): number {
    let total = 0;

    for (const period of value.periods) {
        if (period.endedAt === null) {
            continue;
        }

        const endedAtMs = Math.min(Date.parse(period.endedAt), todayStartMs);

        total += Math.max(0, endedAtMs - Date.parse(period.startedAt));
    }

    return total;
}

export function toSnapshot(value: TrackingSession | null): TrackingSnapshot | null {
    if (!value) {
        return null;
    }

    const todayStartMs = startOfDay(new TrustedDate()).getTime();
    const excludedMs = earlierDaysMsOf(value, todayStartMs) + adjustmentMsOf(value, todayStartMs);

    return {
        sessionId: value.clientSessionId,
        organizationSlug: value.organizationSlug,
        task: { id: value.taskId, title: value.taskTitle, projectName: value.projectName },
        status: value.status,
        startedAt: value.startedAt,
        durationMs: Math.max(0, value.durationMs - excludedMs),
        runningSince:
            value.runningSince === null ? null : Math.max(value.runningSince, todayStartMs),
        syncState: value.syncState,
        dailyBaselineMs: getDailyBaselineMs(value.taskId)
    };
}

export function getSnapshot(): TrackingSnapshot | null {
    return toSnapshot(tracking);
}

export function listPendingSessions(userId: string): TrackingSession[] {
    const rows = getDb()
        .prepare(
            `SELECT * FROM tracking_sessions
             WHERE user_id = ? AND sync_state IN ('pending', 'failed')
             ORDER BY updated_at ASC`
        )
        .all(userId) as unknown as TrackedSessionRow[];

    return intactRows('tracking_sessions', rows).map(rowToSession);
}

export function listClosedUnsyncedToday(
    userId: string,
    organizationSlug: string
): TrackingSession[] {
    const todayStart = startOfDay(new TrustedDate()).toISOString();
    const rows = getDb()
        .prepare(
            `SELECT * FROM tracking_sessions
             WHERE user_id = ? AND organization_slug = ? AND is_current = 0
               AND sync_state IN ('pending', 'failed') AND started_at >= ?
             ORDER BY started_at ASC`
        )
        .all(userId, organizationSlug, todayStart) as unknown as TrackedSessionRow[];

    return intactRows('tracking_sessions', rows).map(rowToSession);
}

function holdsSentState(row: TrackedSessionRow, sent: SentTrackingState): boolean {
    const sentPeriods = JSON.stringify(sent.periods);

    if (tracking?.clientSessionId === row.client_session_id) {
        return tracking.status === sent.status && JSON.stringify(tracking.periods) === sentPeriods;
    }

    return row.status === sent.status && row.periods_json === sentPeriods;
}

export function setSyncState(
    clientSessionId: string,
    syncState: TrackingSyncState,
    sent?: SentTrackingState
): TrackingSession | null {
    const db = getDb();
    const row = db
        .prepare('SELECT * FROM tracking_sessions WHERE client_session_id = ?')
        .get(clientSessionId) as TrackedSessionRow | undefined;

    if (!row) {
        return null;
    }

    if (
        syncState === TRACKING_SYNC_STATE.SYNCED &&
        sent !== undefined &&
        !holdsSentState(row, sent)
    ) {
        return null;
    }

    if (syncState === TRACKING_SYNC_STATE.SYNCED && row.is_current === 0) {
        awaitRecord(row);
        deleteRow(clientSessionId);
    } else {
        db.prepare(
            'UPDATE tracking_sessions SET sync_state = ?, updated_at = ? WHERE client_session_id = ?'
        ).run(syncState, new TrustedDate().toISOString(), clientSessionId);
    }

    if (!tracking || tracking.clientSessionId !== clientSessionId) {
        return null;
    }

    tracking.syncState = syncState;

    return tracking;
}

function awaitRecord(row: TrackedSessionRow): void {
    if (!verifyRow('tracking_sessions', row)) {
        return;
    }

    const session = rowToSession(row);

    awaitingRecord = [
        ...awaitingRecord.filter((item) => item.clientSessionId !== session.clientSessionId),
        {
            clientSessionId: session.clientSessionId,
            userId: session.userId,
            organizationSlug: session.organizationSlug,
            taskId: session.taskId,
            taskTitle: session.taskTitle,
            projectName: session.projectName,
            startedAt: session.startedAt,
            periods: session.periods.filter((period) => period.endedAt !== null),
            acceptedAt: new TrustedDate().now()
        }
    ];
}

export function listAwaitingRecordToday(
    userId: string,
    organizationSlug: string
): AwaitingRecordSession[] {
    const now = new TrustedDate().now();
    const todayStart = startOfDay(new Date(now)).getTime();

    awaitingRecord = awaitingRecord.filter(
        (item) =>
            now - item.acceptedAt <= AWAITING_RECORD_TTL_MS &&
            Date.parse(item.startedAt) >= todayStart
    );

    return awaitingRecord.filter(
        (item) => item.userId === userId && item.organizationSlug === organizationSlug
    );
}

export function forgetAwaitingRecord(clientSessionIds: string[]): void {
    if (clientSessionIds.length === 0) {
        return;
    }

    const recorded = new Set(clientSessionIds);

    awaitingRecord = awaitingRecord.filter((item) => !recorded.has(item.clientSessionId));
}

function closeOpenPeriod(target: TrackingSession, at: Instant): void {
    const open = target.periods.at(-1);

    if (open && open.endedAt === null) {
        open.endedAt = at.iso < open.startedAt ? open.startedAt : at.iso;
    }

    target.durationMs += elapsedUntil(target, at.mono);

    target.runningSince = null;
    target.runningSinceMono = null;
}

export function startTracking(
    input: StartTrackingInput,
    userId: string
): Outcome<TrackingSession, TrackingError> {
    if (tracking) {
        return failure(TRACKING_ERROR_CODE.ALREADY_TRACKING);
    }

    const instant = trustedInstant();
    const startedAt = instant.iso;

    accepted = null;

    tracking = {
        clientSessionId: randomUUID(),
        userId,
        organizationSlug: input.organizationSlug,
        taskId: input.taskId,
        taskTitle: input.taskTitle,
        projectName: input.projectName,
        status: TRACKING_STATUS.RUNNING,
        startedAt,
        durationMs: 0,
        runningSince: Date.parse(startedAt),
        runningSinceMono: instant.mono,
        periods: [{ startedAt, endedAt: null }],
        syncState: TRACKING_SYNC_STATE.PENDING
    };

    writeCheckpoint();
    startCheckpointTimer();

    return { ok: true, value: tracking };
}

export function pauseTracking(at: Instant = instantNow()): Outcome<TrackingSession, TrackingError> {
    if (!tracking) {
        return failure(TRACKING_ERROR_CODE.NOT_TRACKING);
    }

    if (tracking.status !== TRACKING_STATUS.RUNNING) {
        return failure(TRACKING_ERROR_CODE.NOT_RUNNING);
    }

    closeOpenPeriod(tracking, at);
    tracking.status = TRACKING_STATUS.PAUSED;
    tracking.syncState = TRACKING_SYNC_STATE.PENDING;

    stopCheckpointTimer();
    writeCheckpoint();

    return { ok: true, value: tracking };
}

export function resumeTracking(
    at: Instant = instantNow()
): Outcome<TrackingSession, TrackingError> {
    if (!tracking) {
        return failure(TRACKING_ERROR_CODE.NOT_TRACKING);
    }

    if (tracking.status !== TRACKING_STATUS.PAUSED) {
        return failure(TRACKING_ERROR_CODE.NOT_PAUSED);
    }

    const earliest = tracking.periods.at(-1)?.endedAt ?? tracking.startedAt;
    const startedAtMs = Math.max(Date.parse(at.iso), Date.parse(earliest));
    const startedAt = new Date(startedAtMs).toISOString();

    tracking.periods.push({ startedAt, endedAt: null });
    tracking.status = TRACKING_STATUS.RUNNING;
    tracking.runningSince = startedAtMs;
    tracking.runningSinceMono = at.mono + (startedAtMs - Date.parse(at.iso));
    tracking.syncState = TRACKING_SYNC_STATE.PENDING;

    writeCheckpoint();
    startCheckpointTimer();

    return { ok: true, value: tracking };
}

export function switchTracking(
    input: StartTrackingInput,
    userId: string,
    closeAt?: Instant
): Outcome<{ closed: TrackingSession | null; opened: TrackingSession }, TrackingError> {
    if (!tracking) {
        return { ok: false, error: { code: TRACKING_ERROR_CODE.NOT_TRACKING } };
    }

    if (tracking.taskId === input.taskId && tracking.organizationSlug === input.organizationSlug) {
        return { ok: true, value: { closed: null, opened: tracking } };
    }

    const instant = instantNow();
    const at = Date.parse(instant.iso);
    const boundary = instant.iso;

    if (tracking.status === TRACKING_STATUS.RUNNING) {
        closeOpenPeriod(tracking, closeAt ?? instant);
    }

    tracking.status = TRACKING_STATUS.PAUSED;
    tracking.syncState = TRACKING_SYNC_STATE.PENDING;

    const closed = tracking;

    accepted = null;

    upsertRow(closed, closed.durationMs, closed.periods, false);

    tracking = {
        clientSessionId: randomUUID(),
        userId,
        organizationSlug: input.organizationSlug,
        taskId: input.taskId,
        taskTitle: input.taskTitle,
        projectName: input.projectName,
        status: TRACKING_STATUS.RUNNING,
        startedAt: boundary,
        durationMs: 0,
        runningSince: at,
        runningSinceMono: instant.mono,
        periods: [{ startedAt: boundary, endedAt: null }],
        syncState: TRACKING_SYNC_STATE.PENDING
    };

    writeCheckpoint();
    startCheckpointTimer();

    return { ok: true, value: { closed, opened: tracking } };
}

export function stopTracking(at: Instant = instantNow()): Outcome<TrackingSession, TrackingError> {
    if (!tracking) {
        return failure(TRACKING_ERROR_CODE.NOT_TRACKING);
    }

    if (tracking.status === TRACKING_STATUS.RUNNING) {
        closeOpenPeriod(tracking, at);
    }

    tracking.status = TRACKING_STATUS.PAUSED;
    tracking.syncState = TRACKING_SYNC_STATE.PENDING;

    stopCheckpointTimer();

    const closed = tracking;

    upsertRow(closed, closed.durationMs, closed.periods, false);
    tracking = null;
    accepted = null;

    return { ok: true, value: closed };
}

export function abandonTracking(): TrackingSession | null {
    awaitingRecord = [];

    if (!tracking) {
        return null;
    }

    if (tracking.status === TRACKING_STATUS.RUNNING) {
        pauseTracking();
    } else {
        writeCheckpoint();
    }

    stopCheckpointTimer();

    const abandoned = tracking;
    tracking = null;
    accepted = null;

    return abandoned;
}

export function trimRestoredSession(
    clientSessionId: string,
    idleStartedAt: string
): TrackingSession | null {
    if (!tracking || tracking.clientSessionId !== clientSessionId) {
        return null;
    }

    const last = tracking.periods.at(-1);

    if (!last || last.endedAt === null) {
        return tracking;
    }

    const endedAtMs = Date.parse(last.endedAt);
    const cutMs = Math.max(
        Date.parse(last.startedAt),
        Math.min(endedAtMs, Date.parse(idleStartedAt))
    );

    last.endedAt = new Date(cutMs).toISOString();
    tracking.durationMs = Math.max(0, tracking.durationMs - (endedAtMs - cutMs));

    upsertRow(tracking, tracking.durationMs, tracking.periods, true);

    return tracking;
}

export function discardCurrentSession(clientSessionId: string): void {
    if (tracking && tracking.clientSessionId === clientSessionId) {
        stopCheckpointTimer();
        tracking = null;
        accepted = null;
    }

    deleteRow(clientSessionId);
}

export function markPeriodsAccepted(
    clientSessionId: string,
    periods: { startedAt: string; timeEntryId: number }[]
): void {
    if (!tracking || tracking.clientSessionId !== clientSessionId) {
        return;
    }

    if (accepted?.sessionId !== clientSessionId) {
        accepted = { sessionId: clientSessionId, entries: new Map(), adjustments: new Map() };
    }

    for (const period of periods) {
        accepted.entries.set(period.startedAt, period.timeEntryId);
    }
}

export function isSessionSynced(clientSessionId: string): boolean {
    const row = getDb()
        .prepare('SELECT sync_state FROM tracking_sessions WHERE client_session_id = ?')
        .get(clientSessionId) as Pick<TrackedSessionRow, 'sync_state'> | undefined;

    return row === undefined || row.sync_state === TRACKING_SYNC_STATE.SYNCED;
}

export function markUpsertAccepted(clientSessionId: string): void {
    upsertAccepted = { sessionId: clientSessionId, at: new TrustedDate().now() };
}

export function getUpsertAcceptedAt(clientSessionId: string): number | null {
    return upsertAccepted?.sessionId === clientSessionId ? upsertAccepted.at : null;
}

export function getAcceptedClosedPeriods(): {
    sessionId: string;
    periods: AcceptedPeriod[];
} | null {
    if (!tracking || !accepted || accepted.sessionId !== tracking.clientSessionId) {
        return null;
    }

    const known = accepted.entries;

    return {
        sessionId: tracking.clientSessionId,
        periods: tracking.periods.flatMap((period): AcceptedPeriod[] => {
            const timeEntryId = known.get(period.startedAt);

            return period.endedAt !== null && timeEntryId !== undefined
                ? [{ ...period, timeEntryId }]
                : [];
        })
    };
}

export function removePeriodsFromCurrentSession(
    clientSessionId: string,
    starts: Set<string>
): { removedMs: number; remainingPeriods: number } | null {
    if (!tracking || tracking.clientSessionId !== clientSessionId) {
        return null;
    }

    const known =
        accepted?.sessionId === clientSessionId ? accepted.entries : new Map<string, number>();
    const doomed = tracking.periods.filter(
        (period) =>
            period.endedAt !== null && starts.has(period.startedAt) && known.has(period.startedAt)
    );

    if (doomed.length === 0) {
        return { removedMs: 0, remainingPeriods: tracking.periods.length };
    }

    const removedMs = doomed.reduce(
        (total, period) =>
            total + Date.parse(period.endedAt as string) - Date.parse(period.startedAt),
        0
    );

    tracking.periods = tracking.periods.filter((period) => !doomed.includes(period));
    tracking.durationMs = Math.max(0, tracking.durationMs - removedMs);

    for (const period of doomed) {
        known.delete(period.startedAt);
        accepted?.adjustments.delete(period.startedAt);
    }

    writeCheckpoint();

    return { removedMs, remainingPeriods: tracking.periods.length };
}

export function setPeriodAdjustments(
    clientSessionId: string,
    adjustments: Map<string, number>
): boolean {
    if (!tracking || tracking.clientSessionId !== clientSessionId) {
        return false;
    }

    if (accepted?.sessionId !== clientSessionId) {
        return false;
    }

    const next = new Map<string, number>();

    for (const [startedAt, ms] of adjustments) {
        if (accepted.entries.has(startedAt) && ms !== 0) {
            next.set(startedAt, ms);
        }
    }

    const changed =
        next.size !== accepted.adjustments.size ||
        [...next].some(([startedAt, ms]) => accepted?.adjustments.get(startedAt) !== ms);

    accepted.adjustments = next;

    return changed;
}
