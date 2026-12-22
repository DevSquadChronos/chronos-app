import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { TRACKING_ERROR_CODE, TRACKING_STATUS, TRACKING_SYNC_STATE } from '@/contracts/tracking';
import type {
    StartTrackingInput,
    TrackingError,
    TrackingResult,
    TrackingSyncState
} from '@/contracts/tracking';
import { TIME_SUMMARY_PERIOD, buildPeriodWindows } from '@/helpers/periods';
import { ENTRIES_READ_LIMIT, RECONCILE_SETTLE_MS } from '@/main/constants/reconcile';
import {
    discardSessionEntries as discardActivityEntries,
    reportNowFor,
    startActivityReportTimer,
    stopActivityReportTimer
} from '@/main/services/activity-report';
import { TrustedDate } from '@/main/services/clock';
import { startIdleWatch, stopIdleWatch, takePendingIdleInstant } from '@/main/services/idle';
import { recordTaskTracked } from '@/main/services/recent-tracked-tasks';
import {
    discardSessionEntries as discardScreenshotEntries,
    startCaptureTimer,
    stopCaptureTimer
} from '@/main/services/screenshot';
import { clearSession, readSession } from '@/main/services/storage';
import { pauseAllSync } from '@/main/services/sync/account';
import { clearBackoff } from '@/main/services/sync/backoff';
import { setRetryHandler } from '@/main/services/sync/control-queue';
import { notifySyncStateChanged } from '@/main/services/sync/events';
import { readTimeEntries } from '@/main/services/time-entries';
import {
    discardSessionEntries as discardTimeReportEntries,
    reportNowFor as reportTimeNowFor,
    startTimeReportTimer,
    stopTimeReportTimer
} from '@/main/services/time-report';
import {
    abandonTracking,
    discardCurrentSession,
    getAcceptedClosedPeriods,
    getSnapshot,
    getTracking,
    getUpsertAcceptedAt,
    markPeriodsAccepted,
    markUpsertAccepted,
    pauseTracking,
    removePeriodsFromCurrentSession,
    setPeriodAdjustments,
    resumeTracking,
    setSyncState,
    startTracking,
    stopTracking,
    switchTracking,
    toSnapshot
} from '@/main/services/tracking';
import { upsertTrackingSession } from '@/main/services/tracking/api';
import {
    findPeriodAdjustments,
    findRemovedPeriods,
    matchPeriodEntries
} from '@/main/services/tracking/reconcile';
import type { Outcome } from '@/main/types/global';
import type { Instant, SentTrackingState, TrackingSession } from '@/main/types/models';
import { emitSessionInvalidated } from './auth-events';
import { emitTimeDataChanged } from './time-data-events';
import { emitProjectArchived, emitTrackingStateChanged } from './tracking-events';
import { isCurrentToken, withSession } from './with-session';

const displayTextSchema = z.string().min(1).max(255);

const startTrackingPayloadSchema = z.object({
    organizationSlug: z
        .string()
        .min(1)
        .max(64)
        .regex(/^[a-z0-9][a-z0-9-]*$/),
    taskId: z.number().int().positive(),
    taskTitle: displayTextSchema,
    projectName: displayTextSchema
}) satisfies z.ZodType<StartTrackingInput, unknown>;

type Transition = () => Outcome<TrackingSession, TrackingError>;

let windowProvider: (() => BrowserWindow | null) | null = null;

function currentWindow(): BrowserWindow | null {
    return windowProvider?.() ?? null;
}

function publishSyncState(
    updated: TrackingSession | null,
    getWindow: () => BrowserWindow | null
): void {
    notifySyncStateChanged();

    if (updated) {
        emitTrackingStateChanged(getWindow(), toSnapshot(updated));
    }
}

function applySyncState(
    clientSessionId: string,
    syncState: TrackingSyncState,
    getWindow: () => BrowserWindow | null
): void {
    publishSyncState(setSyncState(clientSessionId, syncState), getWindow);
}

function applyAcceptedState(
    clientSessionId: string,
    sent: SentTrackingState,
    getWindow: () => BrowserWindow | null
): void {
    publishSyncState(setSyncState(clientSessionId, TRACKING_SYNC_STATE.SYNCED, sent), getWindow);
}

let settledReconcileTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSettledReconcile(
    getWindow: () => BrowserWindow | null,
    organizationSlug: string
): void {
    if (settledReconcileTimer !== null) {
        clearTimeout(settledReconcileTimer);
    }

    settledReconcileTimer = setTimeout(() => {
        settledReconcileTimer = null;
        emitTimeDataChanged(getWindow(), { organizationSlug });
        void reconcileTrackedPeriods(getWindow, organizationSlug);
    }, RECONCILE_SETTLE_MS);
}

type SyncOutcome = TrackingSyncState | typeof TRACKING_ERROR_CODE.PROJECT_ARCHIVED | null;

const upsertChains = new Map<string, Promise<unknown>>();

function syncTracking(
    tracking: TrackingSession,
    token: string,
    getWindow: () => BrowserWindow | null,
    failureTarget: string = tracking.clientSessionId
): Promise<SyncOutcome> {
    const previous = upsertChains.get(tracking.clientSessionId) ?? Promise.resolve();
    const run = previous.then(() => sendTracking(tracking, token, getWindow, failureTarget));
    const tail = run.then(
        () => undefined,
        () => undefined
    );

    upsertChains.set(tracking.clientSessionId, tail);
    void tail.then(() => {
        if (upsertChains.get(tracking.clientSessionId) === tail) {
            upsertChains.delete(tracking.clientSessionId);
        }
    });

    return run;
}

function discardIfLive(clientSessionId: string, getWindow: () => BrowserWindow | null): void {
    if (getTracking()?.clientSessionId !== clientSessionId) {
        return;
    }

    stopCaptureTimer();
    stopActivityReportTimer();
    stopTimeReportTimer();
    discardCurrentSession(clientSessionId);
    stopIdleWatch();
    emitTrackingStateChanged(getWindow(), null);
}

function rejectArchivedSession(
    tracking: TrackingSession,
    getWindow: () => BrowserWindow | null
): void {
    applySyncState(tracking.clientSessionId, TRACKING_SYNC_STATE.REJECTED, getWindow);
    discardIfLive(tracking.clientSessionId, getWindow);
    discardTimeReportEntries(tracking.clientSessionId);
    emitProjectArchived(getWindow());
    emitTimeDataChanged(getWindow(), { organizationSlug: tracking.organizationSlug });
}

async function sendTracking(
    tracking: TrackingSession,
    token: string,
    getWindow: () => BrowserWindow | null,
    failureTarget: string
): Promise<SyncOutcome> {
    const sent: SentTrackingState = {
        status: tracking.status,
        periods: tracking.periods.map((period) => ({ ...period }))
    };
    const result = await upsertTrackingSession(token, tracking);

    if (result.ok) {
        clearBackoff(tracking.clientSessionId);
        markUpsertAccepted(tracking.clientSessionId);
        applyAcceptedState(tracking.clientSessionId, sent, getWindow);
        scheduleSettledReconcile(getWindow, tracking.organizationSlug);

        return TRACKING_SYNC_STATE.SYNCED;
    }

    if (result.error.code === TRACKING_ERROR_CODE.SESSION_EXPIRED && isCurrentToken(token)) {
        pauseAllSync();
        clearSession();
        abandonTracked(getWindow);
        emitSessionInvalidated(getWindow());

        return null;
    }

    if (result.error.code === TRACKING_ERROR_CODE.PROJECT_ARCHIVED) {
        rejectArchivedSession(tracking, getWindow);

        return TRACKING_ERROR_CODE.PROJECT_ARCHIVED;
    }

    const syncState =
        result.error.code === TRACKING_ERROR_CODE.SESSION_REJECTED
            ? TRACKING_SYNC_STATE.REJECTED
            : TRACKING_SYNC_STATE.FAILED;

    applySyncState(failureTarget, syncState, getWindow);

    if (syncState === TRACKING_SYNC_STATE.REJECTED) {
        discardIfLive(failureTarget, getWindow);
        discardTimeReportEntries(tracking.clientSessionId);
        discardActivityEntries(tracking.clientSessionId);
        discardScreenshotEntries(tracking.clientSessionId);
    }

    return syncState;
}

function syncInBackground(
    tracking: TrackingSession,
    token: string,
    getWindow: () => BrowserWindow | null
): void {
    void syncTracking(tracking, token, getWindow);
}

async function syncSwitch(
    closed: TrackingSession,
    opened: TrackingSession,
    token: string,
    getWindow: () => BrowserWindow | null
): Promise<void> {
    const closedState = await syncTracking(closed, token, getWindow, opened.clientSessionId);

    if (closedState === null) {
        return;
    }

    if (getTracking()?.clientSessionId !== opened.clientSessionId) {
        return;
    }

    const openedState = await syncTracking(opened, token, getWindow);

    if (
        openedState === TRACKING_SYNC_STATE.SYNCED &&
        closedState !== TRACKING_SYNC_STATE.SYNCED &&
        closedState !== TRACKING_ERROR_CODE.PROJECT_ARCHIVED
    ) {
        applySyncState(opened.clientSessionId, closedState, getWindow);
    }
}

export function applyTrackingTransition(
    transition: Transition,
    getWindow: () => BrowserWindow | null
): TrackingResult {
    const result = transition();

    if (!result.ok) {
        return { ok: false, error: result.error };
    }

    const snapshot = toSnapshot(result.value);
    const stored = readSession();

    if (stored) {
        syncInBackground(result.value, stored.token, getWindow);
    }

    emitTrackingStateChanged(getWindow(), snapshot);

    return { ok: true, tracking: snapshot };
}

function startTracked(): void {
    startCaptureTimer();
    startActivityReportTimer();
    startTimeReportTimer();
    startIdleWatch();
}

export function startTrackedSession(
    input: StartTrackingInput,
    userId: string,
    getWindow: () => BrowserWindow | null
): TrackingResult {
    const result = applyTrackingTransition(() => startTracking(input, userId), getWindow);

    if (result.ok) {
        startTracked();
        recordTaskTracked(input.taskId);
    }

    return result;
}

function stopTracked(): void {
    stopCaptureTimer();
    stopActivityReportTimer();
    stopTimeReportTimer();
    stopIdleWatch();
}

function abandonTracked(getWindow: () => BrowserWindow | null): void {
    const idleStart = takePendingIdleInstant();

    stopTracked();
    abandonTracking(idleStart ?? undefined);
    emitTrackingStateChanged(getWindow(), null);
}

export function abandonOtherMemberTracking(
    userId: string,
    getWindow: () => BrowserWindow | null
): void {
    const live = getTracking();

    if (live && live.userId !== userId) {
        abandonTracked(getWindow);
    }
}

export function applyTrackingSwitch(
    input: StartTrackingInput,
    userId: string,
    getWindow: () => BrowserWindow | null
): TrackingResult {
    const stored = readSession();

    if (!stored) {
        return { ok: false, error: { code: TRACKING_ERROR_CODE.SESSION_EXPIRED } };
    }

    const current = getTracking();
    const wasRunning = current?.status === TRACKING_STATUS.RUNNING;
    const isSameTask =
        current?.taskId === input.taskId && current.organizationSlug === input.organizationSlug;
    const closeAt = isSameTask ? null : takePendingIdleInstant();
    const result = switchTracking(input, userId, closeAt ?? undefined);

    if (!result.ok) {
        return { ok: false, error: result.error };
    }

    const { closed, opened } = result.value;
    const snapshot = toSnapshot(opened);

    recordTaskTracked(opened.taskId);

    if (!wasRunning && opened.status === TRACKING_STATUS.RUNNING) {
        startTracked();
    } else if (closed) {
        reportNowFor(closed);
        reportTimeNowFor(closed);
    }

    if (closed) {
        void syncSwitch(closed, opened, stored.token, getWindow);
    } else {
        syncInBackground(opened, stored.token, getWindow);
    }

    emitTrackingStateChanged(getWindow(), snapshot);

    return { ok: true, tracking: snapshot };
}

export function pauseTrackedSession(
    getWindow: () => BrowserWindow | null,
    at: Instant | null = takePendingIdleInstant()
): TrackingResult {
    const result = applyTrackingTransition(() => pauseTracking(at ?? undefined), getWindow);

    if (result.ok) {
        stopTracked();
    }

    return result;
}

export function resumeTrackedSession(getWindow: () => BrowserWindow | null): TrackingResult {
    const result = applyTrackingTransition(resumeTracking, getWindow);

    if (result.ok) {
        startTracked();
    }

    return result;
}

export function pauseTrackedSessionAt(at: Instant): TrackingResult {
    return pauseTrackedSession(currentWindow, at);
}

export function excludeIdleSpanFrom(from: Instant): TrackingResult {
    return applyTrackingTransition(() => {
        const paused = pauseTracking(from);

        return paused.ok ? resumeTracking() : paused;
    }, currentWindow);
}

export function stopTrackedSession(getWindow: () => BrowserWindow | null): TrackingResult {
    const stored = readSession();

    if (!stored) {
        return { ok: false, error: { code: TRACKING_ERROR_CODE.SESSION_EXPIRED } };
    }

    const wasRunning = getTracking()?.status === TRACKING_STATUS.RUNNING;

    stopTracked();

    const result = stopTracking();

    if (!result.ok) {
        console.error('[tracking] stop failed', result.error.code);

        return { ok: false, error: result.error };
    }

    if (wasRunning) {
        reportNowFor(result.value);
        reportTimeNowFor(result.value);
    }

    syncInBackground(result.value, stored.token, getWindow);
    emitTrackingStateChanged(getWindow(), null);

    return { ok: true, tracking: null };
}

export function startTrackedTask(
    input: StartTrackingInput,
    getWindow: () => BrowserWindow | null
): TrackingResult {
    const stored = readSession();

    if (!stored) {
        return { ok: false, error: { code: TRACKING_ERROR_CODE.SESSION_EXPIRED } };
    }

    return startTrackedSession(input, stored.userId, getWindow);
}

export function switchTrackedTask(
    input: StartTrackingInput,
    getWindow: () => BrowserWindow | null
): TrackingResult {
    const stored = readSession();

    if (!stored) {
        return { ok: false, error: { code: TRACKING_ERROR_CODE.SESSION_EXPIRED } };
    }

    return applyTrackingSwitch(input, stored.userId, getWindow);
}

export function registerTrackingHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    windowProvider = getWindow;

    setRetryHandler(async (session) => {
        const stored = readSession();

        if (!stored) {
            return;
        }

        const live = getTracking();
        const target = live?.clientSessionId === session.clientSessionId ? live : session;

        await syncTracking(target, stored.token, getWindow);
    });

    ipc.handle('tracking:get-state', async (): Promise<TrackingResult> => {
        return { ok: true, tracking: getSnapshot() };
    });

    ipc.handle('tracking:start', async (_event, payload: unknown): Promise<TrackingResult> => {
        const parsed = startTrackingPayloadSchema.safeParse(payload);

        if (!parsed.success) {
            return { ok: false, error: { code: TRACKING_ERROR_CODE.UNKNOWN_ERROR } };
        }

        return startTrackedTask(parsed.data, getWindow);
    });

    ipc.handle('tracking:switch', async (_event, payload: unknown): Promise<TrackingResult> => {
        const parsed = startTrackingPayloadSchema.safeParse(payload);

        if (!parsed.success) {
            return { ok: false, error: { code: TRACKING_ERROR_CODE.UNKNOWN_ERROR } };
        }

        return switchTrackedTask(parsed.data, getWindow);
    });

    ipc.handle('tracking:pause', async (): Promise<TrackingResult> => {
        return pauseTrackedSession(getWindow);
    });

    ipc.handle('tracking:resume', async (): Promise<TrackingResult> => {
        return resumeTrackedSession(getWindow);
    });

    ipc.handle('tracking:stop', async (): Promise<TrackingResult> => {
        return stopTrackedSession(getWindow);
    });
}

export async function reconcileTrackedPeriods(
    getWindow: () => BrowserWindow | null,
    organizationSlug: string | null
): Promise<void> {
    try {
        const session = getTracking();

        if (
            !session ||
            (organizationSlug !== null && session.organizationSlug !== organizationSlug)
        ) {
            return;
        }

        const acceptedAt = getUpsertAcceptedAt(session.clientSessionId);

        if (
            session.syncState !== TRACKING_SYNC_STATE.SYNCED ||
            (acceptedAt !== null && new TrustedDate().now() - acceptedAt < RECONCILE_SETTLE_MS) ||
            !session.periods.some((period) => period.endedAt !== null)
        ) {
            return;
        }

        const window = buildPeriodWindows(new TrustedDate())[TIME_SUMMARY_PERIOD.TODAY];
        const result = await withSession(getWindow, (token) =>
            readTimeEntries(token, session.organizationSlug)
        );

        if (!result.ok || result.value.length >= ENTRIES_READ_LIMIT) {
            return;
        }

        if (getTracking()?.clientSessionId !== session.clientSessionId) {
            return;
        }

        markPeriodsAccepted(
            session.clientSessionId,
            matchPeriodEntries({
                periods: session.periods,
                entries: result.value,
                taskId: session.taskId
            })
        );

        const accepted = getAcceptedClosedPeriods();

        if (
            !accepted ||
            accepted.sessionId !== session.clientSessionId ||
            accepted.periods.length === 0
        ) {
            return;
        }

        const removed = findRemovedPeriods({
            eligible: accepted.periods,
            entries: result.value,
            window
        });
        const removedStarts = new Set(removed.map((period) => period.startedAt));
        const adjustments = findPeriodAdjustments({
            periods: getTracking()?.periods ?? [],
            accepted: accepted.periods.filter((period) => !removedStarts.has(period.startedAt)),
            entries: result.value
        });
        const outcome =
            removed.length > 0
                ? removePeriodsFromCurrentSession(session.clientSessionId, removedStarts)
                : null;
        const removedTime = outcome !== null && outcome.removedMs > 0;
        const adjusted = setPeriodAdjustments(session.clientSessionId, adjustments);

        if (!removedTime && !adjusted) {
            return;
        }

        emitTrackingStateChanged(getWindow(), toSnapshot(getTracking()));

        if (outcome?.remainingPeriods === 0) {
            discardCurrentSession(session.clientSessionId);
            emitTrackingStateChanged(getWindow(), null);
        }
    } catch (error) {
        console.error(
            '[tracking] reconcile failed',
            error instanceof Error ? error.message : 'unknown error'
        );
    }
}

export function syncRestoredTracking(getWindow: () => BrowserWindow | null): void {
    const tracking = getTracking();
    const stored = readSession();

    if (!tracking || !stored) {
        return;
    }

    syncInBackground(tracking, stored.token, getWindow);
}

export function syncOnQuit(): void {
    stopCaptureTimer();
    stopActivityReportTimer();
    stopTimeReportTimer();

    const tracking = getTracking();
    const stored = readSession();

    if (!tracking || !stored) {
        return;
    }

    void upsertTrackingSession(stored.token, tracking);
}
